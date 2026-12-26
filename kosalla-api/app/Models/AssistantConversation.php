<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Percakapan customer dengan Asisten AI (G4 §4.2). `outcome` null = masih berjalan;
 * `jadi_tiket` tidak pernah ditimpa hasil lain.
 */
class AssistantConversation extends Model
{
    public const OUTCOMES = ['terjawab', 'belum_terjawab', 'luar_lingkup', 'produk_lain', 'jadi_tiket'];

    /** Tawarkan tiket setelah sekian umpan balik "Belum terjawab". */
    public const OFFER_AFTER_NEGATIVE = 2;

    protected $fillable = ['channel', 'organization_id', 'user_id', 'outcome', 'ticket_id'];

    protected $attributes = ['channel' => 'portal'];

    protected $casts = ['organization_id' => 'integer', 'user_id' => 'integer', 'ticket_id' => 'integer'];

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function messages(): HasMany
    {
        return $this->hasMany(AssistantMessage::class)->orderBy('id');
    }

    public function firstQuestion(): ?string
    {
        return $this->messages()->where('role', 'user')->value('content');
    }

    /** Jawaban terakhir belum terjawab / ditolak karena produk lain, atau sudah ≥ 2 kali "Belum terjawab". */
    public function offerTicket(): bool
    {
        $last = $this->messages()->where('role', 'assistant')->reorder('id', 'desc')->first();
        if ($last?->unanswered || $last?->other_product) {
            return true;
        }

        return $this->messages()->where('feedback', 'belum')->count() >= self::OFFER_AFTER_NEGATIVE;
    }
}
