<?php

namespace App\Services\Ai;

use App\Models\AssistantConversation;
use App\Models\AssistantMessage;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Ai\Contracts\ChatClient;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Throwable;

/**
 * Otak Asisten AI (G4 §4.2). Tidak tahu HTTP atau kanal: portal hanya salah satu
 * pemakainya (nanti WhatsApp). Alur: penyaring → konteks (KB + dokumen customer) →
 * penjawab → simpan. Pertanyaan tentang produk yang bukan milik organisasi ditolak dengan
 * kalimat tetap sebelum penjawab. Teks disensor sebelum ke AI; percakapan menyimpan teks asli.
 */
class AssistantService
{
    /** Berapa pertanyaan sebelumnya yang dicoba untuk permintaan lanjutan. */
    private const FOLLOW_UP_LOOKBACK = 3;

    private const UNANSWERED_FALLBACK = 'Maaf, informasinya belum tersedia. Silakan buat tiket agar engineer Viriya membantu.';

    private const DRAFT_SUBJECT_CHARS = 120;

    public function __construct(
        private ChatClient $chat,
        private AiGate $gate,
        private AiSlots $slots,
        private AiUsage $usage,
        private AssistantGuard $guard,
        private AssistantContext $context,
        private OtherProductSignal $otherProduct,
    ) {}

    public function start(User $customer, string $channel = 'portal'): AssistantConversation
    {
        $orgId = $customer->organization_id ? (int) $customer->organization_id : null;
        $this->ensureAllowed($orgId);

        return AssistantConversation::create([
            'channel' => $channel,
            'organization_id' => $orgId,
            'user_id' => $customer->id,
        ]);
    }

    public function reply(AssistantConversation $c, string $text): AssistantMessage
    {
        $this->ensureAllowed($c->organization_id);
        $c->messages()->create(['role' => 'user', 'content' => $text]);
        $history = $this->redactedHistory($c);

        $own = $this->context->productIds($c->organization_id);
        if ($this->guard->classify($history, $this->otherProduct->names($own), $this->otherProduct->otherNames($own)) !== 'lanjut') {
            $message = $c->messages()->create(['role' => 'assistant', 'content' => AssistantPrompts::BLOCKED_REPLY, 'blocked' => true]);
            $this->setOutcome($c, 'luar_lingkup');

            return $message;
        }

        $question = Redactor::redact($text);
        $ctx = $this->context->build($question, $c->organization_id);
        // Pertanyaan yang menghasilkan Konteks: pesan ini, atau pertanyaan sebelumnya untuk lanjutan.
        $basis = $text;
        $smallTalk = AiKbSearch::isSmallTalk($text);
        if ($smallTalk) {
            $ctx = ['text' => '', 'sources' => []];
        } elseif ($this->otherProduct->detect($text, $own, $ctx['text'])) {
            $message = $c->messages()->create([
                'role' => 'assistant',
                'content' => AssistantPrompts::otherProductReply($this->otherProduct->names($own)),
                'sources' => [],
                'other_product' => true,
            ]);
            $this->setOutcome($c, 'produk_lain');
            // Sudah dibalas dengan pasti: dihitung terpakai, bukan "belum terjawab".
            $this->usage->record($c->organization_id, 'assistant');
            $c->touch();

            return $message;
        } elseif ($ctx['sources'] === [] && AiKbSearch::codes($text) === []) {
            // Pertanyaan lanjutan ("lalu bagaimana?", "bahasa indo"): mundur ke pertanyaan
            // sebelumnya yang punya sumber. Pertanyaan berkode ("U555?") tidak meminjam
            // sumber kode lain.
            foreach (array_slice(self::previousQuestions($history), 0, self::FOLLOW_UP_LOOKBACK) as $previous) {
                $ctx = $this->context->build($previous, $c->organization_id);
                if ($ctx['sources'] !== []) {
                    $basis = $previous;
                    break;
                }
            }
        }
        // Pertanyaan sungguhan (bukan sapaan/basa-basi) tanpa satu pun sumber relevan =
        // belum terjawab, apa pun tulisan AI. Tidak bergantung pada AI menulis penanda.
        $noSource = !$smallTalk && $ctx['sources'] === [] && count(AiKbSearch::contentWords($text)) >= 2;
        $prompt = "<konteks>\n" . ($ctx['text'] !== '' ? $ctx['text'] : '(kosong)') . "\n</konteks>\n\n"
            . "<percakapan>\n" . AssistantPrompts::history($history) . "\n</percakapan>\n\n"
            . 'Pertanyaan terakhir customer: ' . AssistantContext::inert($question);

        $ask = fn (string $user) => $this->slots->run(fn () => $this->chat->complete([
            ['role' => 'system', 'content' => AssistantPrompts::ANSWER],
            ['role' => 'user', 'content' => $user],
        ]), $this->slotWait());

        [$content, $unanswered] = self::stripMarker($ask($prompt));
        if ($unanswered && ($titles = self::matchingTitles($basis, $ctx['sources'])) !== []) {
            // AI kadang menulis "belum tersedia" padahal artikel tentang hal yang ditanya ada di
            // Konteks (terukur lewat KLH: "U110" saja, pertanyaan berbahasa Inggris, "Backup
            // Oracle saya gagal"). Tanya sekali lagi dengan menunjuk artikelnya; bila tetap
            // belum terjawab, jawaban itu diterima.
            [$content, $unanswered] = self::stripMarker($ask($prompt . "\n\n" . AssistantPrompts::retryNote($titles)));
        }
        if ($noSource && !$unanswered) {
            // Tanpa sumber, apa pun tulisan AI tidak berdasar (mis. menebak dari riwayat
            // percakapan, atau menolak padahal lolos penyaring): pakai kalimat baku.
            $content = self::UNANSWERED_FALLBACK;
            $unanswered = true;
        }
        if (!$unanswered && self::isRefusal($content)) {
            // Sama dengan penolakan penyaring: kalimat tetap, tanpa sumber dan umpan balik.
            $message = $c->messages()->create(['role' => 'assistant', 'content' => AssistantPrompts::BLOCKED_REPLY, 'blocked' => true]);
            $this->setOutcome($c, 'luar_lingkup');
            $this->usage->record($c->organization_id, 'assistant');
            $c->touch();

            return $message;
        }
        $message = $c->messages()->create([
            'role' => 'assistant',
            'content' => $content,
            'sources' => $unanswered ? [] : $ctx['sources'],
            'unanswered' => $unanswered,
        ]);
        if ($unanswered) {
            $this->setOutcome($c, 'belum_terjawab');
        }
        $this->usage->record($c->organization_id, 'assistant', $unanswered);
        $c->touch();

        return $message;
    }

    public function feedback(AssistantMessage $m, bool $answered): AssistantConversation
    {
        if ($m->role !== 'assistant' || $m->blocked || $m->other_product) {
            throw new InvalidArgumentException('Umpan balik hanya untuk jawaban Asisten.');
        }
        $m->update(['feedback' => $answered ? 'terjawab' : 'belum']);
        $c = $m->conversation;
        $this->setOutcome($c, $answered ? 'terjawab' : 'belum_terjawab');

        return $c->fresh();
    }

    /** "Masalah selesai". */
    public function resolve(AssistantConversation $c): void
    {
        $this->setOutcome($c, 'terjawab');
    }

    /** @return array{subject:string, description:string, inventory_item_id:?int} */
    public function ticketDraft(AssistantConversation $c): array
    {
        $items = DB::table('inventory_items')->where('organization_id', $c->organization_id)
            ->orderBy('name')->get(['id', 'name']);
        $itemIds = $items->pluck('id')->map(fn ($id) => (int) $id)->all();

        try {
            $raw = $this->slots->run(fn () => $this->chat->complete([
                ['role' => 'system', 'content' => AssistantPrompts::TICKET_DRAFT],
                ['role' => 'user', 'content' => "DAFTAR PRODUK:\n"
                    . ($items->isEmpty() ? '(tidak ada)' : $items->map(fn ($i) => "{$i->id} - {$i->name}")->implode("\n"))
                    . "\n\n<percakapan>\n" . AssistantPrompts::history($this->redactedHistory($c, full: true)) . "\n</percakapan>"],
            ], ['json' => self::draftSchema()]), $this->slotWait());

            $data = json_decode($raw, true);
            $subject = is_array($data) ? trim((string) ($data['subject'] ?? '')) : '';
            $description = is_array($data) ? trim((string) ($data['description'] ?? '')) : '';
            if ($subject === '' || $description === '') {
                throw new InvalidArgumentException('Draf AI tidak lengkap.');
            }
            $item = isset($data['inventory_item_id']) ? (int) $data['inventory_item_id'] : null;
            $this->usage->record($c->organization_id, 'assistant');

            return [
                'subject' => mb_substr($subject, 0, self::DRAFT_SUBJECT_CHARS),
                'description' => $description,
                'inventory_item_id' => in_array($item, $itemIds, true) ? $item : null,
            ];
        } catch (Throwable) {
            $questions = $c->messages()->where('role', 'user')->pluck('content');

            return [
                'subject' => mb_substr(trim((string) $questions->first()), 0, self::DRAFT_SUBJECT_CHARS),
                'description' => $questions->implode("\n"),
                'inventory_item_id' => null,
            ];
        }
    }

    /** Tautkan percakapan milik $user yang belum bertiket ke tiket organisasi yang sama. */
    public function linkTicket(int $conversationId, User $user, Ticket $ticket): bool
    {
        return DB::transaction(function () use ($conversationId, $user, $ticket) {
            $c = AssistantConversation::query()->lockForUpdate()
                ->whereKey($conversationId)
                ->where('user_id', $user->id)
                ->where('organization_id', $ticket->organization_id)
                ->whereNull('ticket_id')
                ->first();
            if ($c === null) {
                return false;
            }
            $c->update(['ticket_id' => $ticket->id, 'outcome' => 'jadi_tiket']);

            return true;
        });
    }

    /**
     * Judul sumber yang jelas membahas pertanyaan: memuat kode yang ditanya (mis. "U170"), atau,
     * untuk pertanyaan tanpa kode, memuat semua kata pentingnya (minimal dua kata).
     *
     * @param  list<array{title:string}>  $sources
     * @return list<string>
     */
    private static function matchingTitles(string $question, array $sources): array
    {
        $codes = AiKbSearch::codes($question);
        $words = AiKbSearch::contentWords($question);
        $needles = $codes !== [] ? $codes : (count($words) >= 2 ? $words : []);
        if ($needles === []) {
            return [];
        }

        $titles = [];
        foreach ($sources as $source) {
            $title = mb_strtolower((string) $source['title']);
            $found = array_filter($needles, fn (string $w) => (bool) preg_match('/(?<![\p{L}\p{N}])' . preg_quote($w, '/') . '(?![\p{L}\p{N}])/u', $title));
            // Kode: cukup satu kode cocok. Tanpa kode: semua kata penting harus ada di judul.
            if ($codes !== [] ? $found !== [] : count($found) === count($needles)) {
                $titles[] = (string) $source['title'];
            }
        }

        return array_values(array_unique($titles));
    }

    /** Pertanyaan customer sebelum pesan terakhir, terbaru dulu (riwayat sudah disensor). */
    private static function previousQuestions(array $history): array
    {
        $users = array_values(array_filter($history, fn ($m) => $m['role'] === 'user'));
        array_pop($users);

        return array_reverse(array_column($users, 'content'));
    }

    /** @return array{0:string,1:bool} isi tanpa penanda + apakah belum terjawab */
    public static function stripMarker(string $reply): array
    {
        // Hanya penanda di AWAL yang berarti "belum terjawab"; di mana pun letaknya,
        // penanda tidak pernah ditampilkan ke customer.
        $unanswered = str_starts_with(ltrim($reply), AssistantPrompts::UNANSWERED_MARKER);
        $content = str_replace(AssistantPrompts::UNANSWERED_MARKER, '', $reply);
        // Baris "Sumber: …" tulisan model sendiri: sumber sudah ditampilkan sistem.
        $content = preg_replace('/^\s*\**Sumber\**\s*:.*$/mi', '', $content);
        $content = trim(preg_replace("/\n{3,}/", "\n\n", $content));

        $content = self::tidy($content);

        if ($unanswered) {
            return [$content !== '' ? $content : self::UNANSWERED_FALLBACK, true];
        }

        return [$content, false];
    }

    /**
     * Pengaman gaya bila model tetap menulis basa-basi: buang paragraf pembuka salam/maaf,
     * penutup "Apakah ada pertanyaan lain", dan frasa "Berdasarkan Konteks". Hanya bila
     * masih ada isi lain, supaya balasan sapaan ("Halo! Ada yang bisa dibantu?") tetap utuh.
     */
    public static function tidy(string $content): string
    {
        $paras = array_values(array_filter(preg_split('/\n\s*\n/', $content), fn ($p) => trim($p) !== ''));
        $opening = '/^\s*(halo|hai|selamat (datang|pagi|siang|sore|malam)|terima kasih)\b.*(maaf|terima kasih|selamat datang|saya adalah|asisten|menghubungi)/isu';
        $closing = '/^\s*(apakah ada (pertanyaan|hal) lain|semoga\b[^\n]*membantu|terima kasih\.?\s*$)/iu';
        if (count($paras) > 1 && preg_match($opening, $paras[0])) {
            array_shift($paras);
        }
        if (count($paras) > 1 && preg_match($closing, end($paras))) {
            array_pop($paras);
        }
        $text = implode("\n\n", $paras);
        // Frasa "berdasarkan konteks/data …": di awal paragraf dibuang; di tengah kalimat dibuang
        // tanpa memakan baris baru sesudahnya, supaya kalimat pengantar tidak menempel ke butir
        // daftar pertama ("…alias berdasarkan data:\n- U804" tetap "…alias:\n- U804").
        $phrase = 'berdasarkan (?:konteks|artikel|informasi|data|kb)\b[^,.:\n]*';
        $text = preg_replace('/(^|\n)[ \t]*' . $phrase . '[,:][ \t]*/iu', '$1', $text);
        $text = preg_replace_callback('/,?[ \t]+' . $phrase . '([,:])[ \t]*/iu', fn ($m) => $m[1] === ':' ? ':' : ' ', $text);

        // "Sila sebutkan…" → "Silakan sebutkan…"; "Sila pertama" (urutan) dibiarkan.
        $text = preg_replace('/\bSila(?=\s+(?!ke\p{L}+\b|pertama\b)\p{Ll})/u', 'Silakan', $text);

        return trim(preg_replace_callback('/(^|\n\n)(\p{Ll})/u', fn ($m) => $m[1] . mb_strtoupper($m[2]), $text));
    }

    /** Penjawab sendiri menolak dengan kalimat penolakan lingkup (meniru penyaring). */
    private static function isRefusal(string $content): bool
    {
        return str_contains(mb_strtolower($content), 'hanya dapat membantu seputar produk dan layanan viriya');
    }

    private function ensureAllowed(?int $organizationId): void
    {
        if (!$this->gate->allows('assistant', $organizationId)) {
            throw new AssistantNotAllowed(AssistantNotAllowed::MESSAGE);
        }
    }

    private function setOutcome(AssistantConversation $c, string $outcome): void
    {
        $c->refresh();
        if ($c->outcome !== 'jadi_tiket') {
            $c->update(['outcome' => $outcome]);
        }
    }

    /**
     * full=false: tanpa giliran ditolak/belum terjawab/produk lain (untuk penyaring & penjawab); draf tiket butuh semuanya.
     *
     * @return list<array{role:string,content:string}>
     */
    private function redactedHistory(AssistantConversation $c, bool $full = false): array
    {
        $rows = $c->messages()->get(['role', 'content', 'blocked', 'unanswered', 'other_product'])
            ->map(fn ($m) => [
                'role' => $m->role,
                'content' => Redactor::redact($m->content),
                'skip' => $m->role === 'assistant' && ($m->blocked || $m->unanswered || $m->other_product),
            ])
            ->all();

        return $full ? array_map(fn ($m) => ['role' => $m['role'], 'content' => $m['content']], $rows) : AssistantPrompts::withoutBlocked($rows);
    }

    private function slotWait(): int
    {
        return (int) config('ai.slot_wait_seconds', 10);
    }

    private static function draftSchema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'subject' => ['type' => 'string'],
                'description' => ['type' => 'string'],
                'inventory_item_id' => ['type' => ['integer', 'null']],
            ],
            'required' => ['subject', 'description', 'inventory_item_id'],
        ];
    }
}
