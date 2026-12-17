<?php

namespace App\Services\Ai;

use App\Models\AiTopic;
use App\Models\User;
use App\Services\Ai\Contracts\ChatClient;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * "✦ Buat artikel KB" dari topik (G4 fitur 25). AI menyusun draf dari tiket yang
 * sudah selesai (tanpa catatan internal), lalu draf masuk alur wizard KB yang sudah
 * ada sebagai `user_articles` berstatus draft (Ruling R5). Tidak pernah terbit sendiri.
 */
class TopicArticleService
{
    public const MAX_TICKETS = 10;

    public const TICKET_CHARS = 2000;

    private const STAFF_ROLES = [1, 2];

    public function __construct(
        private ChatClient $chat,
        private AiGate $gate,
        private AiSlots $slots,
        private AiUsage $usage,
        private TopicQuery $topics,
    ) {}

    /** @return int id user_articles */
    public function create(User $user, int $topicId): int
    {
        if (!$this->gate->featureOn('topics')) {
            throw new AiFeatureNotAllowed(AiFeatureNotAllowed::MESSAGE);
        }
        $rows = $this->topics->groupRows($user, $topicId);
        if ($rows->isEmpty()) {
            throw new ModelNotFoundException();
        }
        $first = $rows->first();
        if ($first->master_product_id === null) {
            throw new InvalidArgumentException('Topik tanpa produk tidak bisa dibuatkan artikel.');
        }
        $this->ensureNoArticle($rows->pluck('id')->all());

        $tickets = DB::table('tickets')
            ->whereIn('id', $rows->pluck('ticket_ids')->flatten()->unique()->all())
            ->where('status', 'closed')
            ->orderByDesc('updated_at')
            ->limit(self::MAX_TICKETS)
            ->get(['id', 'subject', 'description_html']);
        if ($tickets->isEmpty()) {
            throw new InvalidArgumentException('Belum ada tiket selesai di topik ini.');
        }

        $raw = $this->slots->run(fn () => $this->chat->complete([
            ['role' => 'system', 'content' => AssistantPrompts::TOPIC_ARTICLE],
            ['role' => 'user', 'content' => "<tiket>\n" . $this->ticketsText($tickets) . "\n</tiket>"],
        ], ['json' => self::schema()]), (int) config('ai.slot_wait_seconds', 10));
        [$title, $html] = self::article($raw);
        $this->usage->record((int) $first->organization_id, 'topics');

        return DB::transaction(function () use ($rows, $first, $user, $title, $html) {
            $this->ensureNoArticle($rows->pluck('id')->all(), lock: true);
            $now = now();
            $id = (int) DB::table('user_articles')->insertGetId([
                'organization_id' => $first->organization_id,
                'product_id' => $first->master_product_id,
                'title' => $title,
                'body_html' => $html,
                'status' => 'draft',
                'created_by' => $user->id,
                'updated_by' => $user->id,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            AiTopic::query()->whereIn('id', $rows->pluck('id'))->update(['user_article_id' => $id]);

            return $id;
        });
    }

    private function ensureNoArticle(array $topicIds, bool $lock = false): void
    {
        $existing = AiTopic::query()->whereIn('id', $topicIds)->when($lock, fn ($q) => $q->lockForUpdate())
            ->whereNotNull('user_article_id')->value('user_article_id');
        if ($existing !== null) {
            throw new ArticleAlreadyExists((int) $existing);
        }
    }

    private function ticketsText($tickets): string
    {
        $replies = DB::table('ticket_comments as c')
            ->join('users as u', 'u.id', '=', 'c.user_id')
            ->whereIn('c.ticket_id', $tickets->pluck('id'))
            ->where('c.is_internal', false)
            ->whereIn('u.master_role_id', self::STAFF_ROLES)
            ->orderBy('c.id')
            ->get(['c.ticket_id', 'c.body'])
            ->groupBy('ticket_id');

        return $tickets->values()->map(function ($t, $i) use ($replies) {
            $text = 'Tiket ' . ($i + 1) . "\nSubjek: " . self::plain((string) $t->subject)
                . "\nMasalah: " . self::plain((string) $t->description_html)
                . "\nBalasan engineer: " . collect($replies->get($t->id, []))->map(fn ($r) => self::plain((string) $r->body))->implode(' | ');

            return mb_substr($text, 0, self::TICKET_CHARS);
        })->implode("\n\n");
    }

    /** @return array{0:string,1:string} judul + body_html (semua di-escape) */
    private static function article(string $raw): array
    {
        $d = json_decode($raw, true);
        $title = is_array($d) ? trim((string) ($d['judul'] ?? '')) : '';
        $summary = is_array($d) ? trim((string) ($d['ringkasan'] ?? '')) : '';
        $steps = is_array($d) && is_array($d['langkah'] ?? null)
            ? array_values(array_filter(array_map(fn ($s) => trim((string) $s), $d['langkah']), fn ($s) => $s !== ''))
            : [];
        if ($title === '' || $summary === '' || $steps === []) {
            throw new AiUnavailable('Draf artikel AI tidak lengkap.');
        }
        $note = trim((string) ($d['catatan'] ?? ''));

        $html = '<p>' . e($summary) . '</p><h2>Langkah penyelesaian</h2><ol>'
            . implode('', array_map(fn ($s) => '<li>' . e($s) . '</li>', $steps)) . '</ol>'
            . ($note !== '' ? '<p>' . e($note) . '</p>' : '');

        return [mb_substr($title, 0, 255), $html];
    }

    private static function plain(string $html): string
    {
        $text = html_entity_decode(preg_replace('/<[^>]+>/', ' ', $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return Redactor::redact(AssistantContext::inert(trim(preg_replace('/\s+/u', ' ', $text))));
    }

    private static function schema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'judul' => ['type' => 'string'],
                'ringkasan' => ['type' => 'string'],
                'langkah' => ['type' => 'array', 'items' => ['type' => 'string']],
                'catatan' => ['type' => 'string'],
            ],
            'required' => ['judul', 'ringkasan', 'langkah', 'catatan'],
        ];
    }
}
