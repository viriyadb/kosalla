<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Ringkasan AI tiket (G4 fitur 26): Masalah / Sudah dicoba / Posisi sekarang. */
class TicketAiSummary extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['ticket_id', 'masalah', 'sudah_dicoba', 'posisi', 'message_count', 'created_by'];

    protected $casts = ['ticket_id' => 'integer', 'message_count' => 'integer', 'created_by' => 'integer'];

    public static function latestFor(int $ticketId): ?self
    {
        return static::query()->where('ticket_id', $ticketId)->orderByDesc('id')->first();
    }

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
