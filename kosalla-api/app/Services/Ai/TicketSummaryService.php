<?php

namespace App\Services\Ai;

use App\Models\Ticket;
use App\Models\TicketAiSummary;
use App\Models\User;
use App\Services\Ai\Contracts\ChatClient;

/**
 * Ringkasan tiket untuk staf (G4 fitur 26): Masalah / Sudah dicoba / Posisi sekarang.
 * Disimpan bersama jumlah pesan saat dibuat; ada pesan baru → `stale`.
 */
class TicketSummaryService
{
    private const FIELDS = ['masalah', 'sudah_dicoba', 'posisi'];

    public function __construct(
        private ChatClient $chat,
        private AiGate $gate,
        private AiSlots $slots,
        private AiUsage $usage,
        private TicketAiContext $context,
    ) {}

    public function summarize(Ticket $t, User $by): TicketAiSummary
    {
        if (!$this->gate->allows('summary', (int) $t->organization_id)) {
            throw new AiFeatureNotAllowed(AiFeatureNotAllowed::MESSAGE);
        }

        $count = $this->context->messageCount($t);
        $raw = $this->slots->run(fn () => $this->chat->complete([
            ['role' => 'system', 'content' => AssistantPrompts::SUMMARY],
            ['role' => 'user', 'content' => "<tiket>\n" . $this->context->ticketText($t) . "\n</tiket>"],
        ], ['json' => self::schema()]), (int) config('ai.slot_wait_seconds', 10));

        $data = json_decode($raw, true);
        $row = [];
        foreach (self::FIELDS as $f) {
            $value = is_array($data) ? trim((string) ($data[$f] ?? '')) : '';
            if ($value === '') {
                throw new AiUnavailable('Ringkasan AI tidak lengkap.');
            }
            $row[$f] = $value;
        }

        $summary = TicketAiSummary::create($row + [
            'ticket_id' => $t->id,
            'message_count' => $count,
            'created_by' => $by->id,
        ]);
        $this->usage->record((int) $t->organization_id, 'summary');

        return $summary;
    }

    /** @return array{masalah:string, sudah_dicoba:string, posisi:string, created_at:?string, created_by:?string, stale:bool, stale_reason:?string}|null */
    public function latest(Ticket $t): ?array
    {
        $s = TicketAiSummary::latestFor($t->id);
        if ($s === null) {
            return null;
        }

        $reason = $this->staleReason($t, $s);

        return [
            'masalah' => $s->masalah,
            'sudah_dicoba' => $s->sudah_dicoba,
            'posisi' => $s->posisi,
            'created_at' => $s->created_at?->toIso8601String(),
            'created_by' => $s->creator?->name,
            'stale' => $reason !== null,
            'stale_reason' => $reason,
        ];
    }

    /**
     * Kenapa ringkasan ini sudah tidak cocok dengan tiketnya; null = masih cocok.
     * Penutupan didahulukan: "posisi" yang ditulis sebelum tiket ditutup pasti salah,
     * sedangkan menutup tiket tidak menambah pesan (jumlah pesan saja tidak cukup).
     */
    private function staleReason(Ticket $t, TicketAiSummary $s): ?string
    {
        if ($this->context->isClosed($t) && $t->closed_at !== null && $s->created_at !== null && $t->closed_at->gt($s->created_at)) {
            return 'ticket_closed';
        }

        return $this->context->messageCount($t) > $s->message_count ? 'new_messages' : null;
    }

    private static function schema(): array
    {
        return [
            'type' => 'object',
            'properties' => array_fill_keys(self::FIELDS, ['type' => 'string']),
            'required' => self::FIELDS,
        ];
    }
}
