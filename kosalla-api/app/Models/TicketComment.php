<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TicketComment extends Model
{
    use HasFactory;

    protected $fillable = ['ticket_id', 'user_id', 'is_internal', 'body', 'sla_hold', 'ai_assisted'];

    /** Tanda internal draf AI (G4 §4.3): tidak pernah ikut JSON, customer tidak diberi tahu. */
    protected $hidden = ['ai_assisted'];
    // sla_hold (fitur 18): balasan staf "masih kami kerjakan", jam customer belum berjalan.
    protected $casts = ['is_internal' => 'boolean', 'sla_hold' => 'boolean', 'ai_assisted' => 'boolean'];

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(TicketAttachment::class, 'ticket_comment_id');
    }

    /** Artikel KB yang disisipkan di balasan ini (fitur 21 fase 2). */
    public function articles(): \Illuminate\Database\Eloquent\Relations\BelongsToMany
    {
        return $this->belongsToMany(KbArticle::class, 'ticket_comment_articles', 'ticket_comment_id', 'kb_article_id')
            ->orderBy('ticket_comment_articles.id');
    }

    /** Rekan yang disebut di catatan ini (fitur 14 fase 2). */
    public function mentions(): HasMany
    {
        return $this->hasMany(TicketMention::class, 'ticket_comment_id')->orderBy('id');
    }
}
