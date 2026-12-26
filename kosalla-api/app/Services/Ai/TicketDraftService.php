<?php

namespace App\Services\Ai;

use App\Models\Ticket;
use App\Services\Ai\Contracts\ChatClient;

/**
 * Draf balasan engineer (G4 fitur 24). Dibuat hanya saat diklik dan TIDAK PERNAH
 * menulis komentar: draf dikembalikan ke staf, yang menyunting lalu menekan Kirim.
 */
class TicketDraftService
{
    public function __construct(
        private ChatClient $chat,
        private AiGate $gate,
        private AiSlots $slots,
        private AiUsage $usage,
        private TicketAiContext $context,
    ) {}

    /** @return array{content:string, sources:list<array{type:string,title:string,page:?int}>} */
    public function draft(Ticket $t): array
    {
        if (!$this->gate->allows('draft', (int) $t->organization_id)) {
            throw new AiFeatureNotAllowed(AiFeatureNotAllowed::MESSAGE);
        }
        if ($this->context->isClosed($t)) {
            throw new TicketClosed(TicketClosed::MESSAGE);
        }

        $src = $this->context->sources($t);
        $prompt = "<tiket>\n" . $this->context->ticketText($t, withInternal: false) . "\n</tiket>\n\n"
            . "<konteks>\n" . ($src['text'] !== '' ? $src['text'] : '(kosong)') . "\n</konteks>\n\n"
            . 'Tulis draf balasan engineer untuk pesan customer terakhir.';

        $content = trim($this->slots->run(fn () => $this->chat->complete([
            ['role' => 'system', 'content' => AssistantPrompts::DRAFT],
            ['role' => 'user', 'content' => $prompt],
        ]), (int) config('ai.slot_wait_seconds', 10)));

        $this->usage->record((int) $t->organization_id, 'draft');

        return ['content' => self::withoutSignature($content), 'sources' => $src['sources']];
    }

    /** Buang salam penutup + tanda tangan di akhir draf (prompt melarangnya, model kadang tetap menulis). */
    public static function withoutSignature(string $text): string
    {
        $cut = preg_replace('/\n\s*(hormat( kami)?|salam( hormat)?|regards|best regards|terima kasih)\s*,?\s*\n(.{0,60}\n?){0,3}$/iu', '', rtrim($text));

        return rtrim($cut ?? $text);
    }
}
