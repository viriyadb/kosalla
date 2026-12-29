<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu pesan percakapan Asisten. `blocked` = balasan tetap penyaring (luar lingkup /
 * manipulasi); `other_product` = balasan tetap untuk produk yang bukan milik organisasi
 * penanya; `feedback` = umpan balik customer (`terjawab` | `belum`).
 */
class AssistantMessage extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['assistant_conversation_id', 'role', 'content', 'sources', 'unanswered', 'blocked', 'other_product', 'feedback'];

    protected $attributes = ['unanswered' => false, 'blocked' => false, 'other_product' => false];

    protected $casts = ['sources' => 'array', 'unanswered' => 'boolean', 'blocked' => 'boolean', 'other_product' => 'boolean'];

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(AssistantConversation::class, 'assistant_conversation_id');
    }
}
