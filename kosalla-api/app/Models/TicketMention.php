<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Rekan yang disebut di catatan internal (fitur 14 fase 2). */
class TicketMention extends Model
{
    /** Batas nama yang disebut per catatan. */
    public const MAX_PER_NOTE = 10;

    protected $fillable = ['ticket_id', 'ticket_comment_id', 'user_id', 'mentioned_by'];

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function mentioner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mentioned_by');
    }
}
