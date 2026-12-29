<?php

namespace App\Support;

/**
 * Status 3 tahap untuk tampilan "Lacak tiket" (SPEC redesign 2026-12-18 §5); sama dengan
 * apps/client/src/lib/ticket-stage.ts. Selesai: ditutup. Dikerjakan: ada PIC atau balasan
 * Viriya. Diterima: selain itu.
 */
final class TicketStage
{
    public const CLOSED = ['closed', 'close', 'resolved'];

    public static function of(string $status, mixed $closedAt, ?int $assignedTo, bool $hasStaffReply): string
    {
        if ($closedAt || in_array(strtolower(trim($status)), self::CLOSED, true)) {
            return 'selesai';
        }

        return ($assignedTo || $hasStaffReply) ? 'dikerjakan' : 'diterima';
    }
}
