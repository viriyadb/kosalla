<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu pesan percakapan Asisten. `blocked` = balasan tetap penyaring (luar lingkup /
 * manipulasi); `feedback` = umpan balik customer (`terjawab` | `belum`).
 */
class AssistantMessage extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['assistant_conversation_id', 'role', 'content', 'sources', 'unanswered', 'blocked', 'feedback'];

    protected $attributes = ['unanswered' => false, 'blocked' => false];

    protected $casts = ['sources' => 'array', 'unanswered' => 'boolean', 'blocked' => 'boolean'];

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(AssistantConversation::class, 'assistant_conversation_id');
    }
}
