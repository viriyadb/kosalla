<?php

namespace App\Services\Ai;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\TicketPdfService;
use Illuminate\Support\Facades\DB;

/**
 * Bahan AI dari satu tiket untuk staf (G4 §4.3 draf balasan, §4.5 ringkasan):
 * isi tiket + percakapan publik (disensor), serta KB dan dokumen berlabel apa pun
 * untuk produk tiket / khusus organisasinya. Catatan internal hanya untuk ringkasan.
 */
class TicketAiContext
{
    public const MAX_COMMENTS = 20;

    public const COMMENT_CHARS = 1500;

    private const CUSTOMER_ROLE = 3;

    /** Sama dengan label di layar (apps/client/src/lib/ticket-labels.ts). */
    private const STATUS_LABELS = [
        'open' => 'Terbuka',
        'in_progress' => 'Dikerjakan',
        'resolved' => 'Selesai',
    ];

    public function __construct(private AiKbSearch $kb, private AiDocumentSearch $documents) {}

    /**
     * $withInternal = false untuk teks yang hasilnya dibaca customer (draf balasan):
     * catatan internal tidak diambil sama sekali. Larangan di prompt saja terbukti bocor.
     */
    public function ticketText(Ticket $t, bool $withInternal = true): string
    {
        // Status asli di baris pertama: teks dari customer (subjek/deskripsi) diratakan jadi
        // satu baris, jadi tidak bisa menyisipkan baris "Status tiket" tiruan di atasnya.
        $lines = [
            'Status tiket: ' . $this->statusText($t),
            'Subjek: ' . self::clean((string) $t->subject),
            'Deskripsi: ' . self::clean((string) $t->description_html),
            '',
        ];

        $comments = TicketComment::query()
            ->where('ticket_id', $t->id)
            ->when(!$withInternal, fn ($q) => $q->where('is_internal', false))
            ->with('user:id,name,master_role_id')
            ->orderByDesc('id')
            ->limit(self::MAX_COMMENTS)
            ->get()
            ->reverse();

        foreach ($comments as $c) {
            $who = (int) $c->user?->master_role_id === self::CUSTOMER_ROLE ? 'Customer' : 'Engineer';
            $body = self::clean((string) $c->body);
            if (mb_strlen($body) > self::COMMENT_CHARS) {
                $body = mb_substr($body, 0, self::COMMENT_CHARS) . ' [... dipotong]';
            }
            $lines[] = '[' . $c->created_at?->timezone('Asia/Jakarta')->format('Y-m-d H:i') . '] '
                . ($c->is_internal ? '[Catatan internal] ' : '')
                . "{$who} " . ($c->user?->name ?? '-') . ": {$body}";
        }

        return trim(implode("\n", $lines));
    }

    public function isClosed(Ticket $t): bool
    {
        return TicketPdfService::isClosedStatus($t->status);
    }

    private function statusText(Ticket $t): string
    {
        if ($this->isClosed($t)) {
            $at = $t->closed_at?->timezone('Asia/Jakarta')->format('Y-m-d H:i');

            return 'Ditutup' . ($at ? " (ditutup {$at} WIB)" : '');
        }
        $status = trim((string) $t->status);

        return self::STATUS_LABELS[strtolower($status)] ?? self::clean($status);
    }

    public function messageCount(Ticket $t): int
    {
        return TicketComment::query()->where('ticket_id', $t->id)->count();
    }

    /**
     * @return array{text:string, sources:list<array{type:string,title:string,page:?int}>}
     */
    public function sources(Ticket $t): array
    {
        $productIds = $t->inventory_item_id
            ? DB::table('inventory_items')->where('id', $t->inventory_item_id)->whereNotNull('master_product_id')
                ->pluck('master_product_id')->map(fn ($id) => (int) $id)->all()
            : [];
        $query = self::clean((string) $t->subject) . ' ' . $this->lastCustomerMessage($t);

        $blocks = [];
        $sources = [];
        foreach ($this->kb->search($query, $productIds) as $a) {
            $blocks[] = "[Artikel KB: {$a['title']}]\n" . AssistantContext::inert($a['content']);
            $sources[] = ['type' => 'kb', 'title' => $a['title'], 'page' => null];
        }
        foreach ($this->documents->search($query, (int) $t->organization_id, $productIds, 'staff') as $d) {
            $blocks[] = "[Dokumen: {$d['name']}, hlm. {$d['page']}]\n" . AssistantContext::inert($d['content']);
            $sources[] = ['type' => 'document', 'title' => $d['name'], 'page' => $d['page']];
        }

        $unique = [];
        foreach ($sources as $s) {
            $unique[$s['type'] . '|' . $s['title'] . '|' . $s['page']] = $s;
        }

        return ['text' => implode("\n\n", $blocks), 'sources' => array_values($unique)];
    }

    private function lastCustomerMessage(Ticket $t): string
    {
        $body = TicketComment::query()
            ->where('ticket_id', $t->id)
            ->where('is_internal', false)
            ->whereHas('user', fn ($q) => $q->where('master_role_id', self::CUSTOMER_ROLE))
            ->orderByDesc('id')
            ->value('body');

        return self::clean((string) ($body ?? $t->description_html));
    }

    /** HTML → teks biasa, tag pembungkus prompt dibuang, rahasia disensor. */
    private static function clean(string $html): string
    {
        $text = html_entity_decode(preg_replace('/<[^>]+>/', ' ', $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = trim(preg_replace('/\s+/u', ' ', $text));

        return Redactor::redact(AssistantContext::inert($text));
    }
}
