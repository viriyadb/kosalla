<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Riwayat dokumen AI: siapa melakukan apa, kapan (G4 §4.6). */
class AiDocumentEvent extends Model
{
    public const UPDATED_AT = null;

    public const ACTIONS = ['upload', 'new_version', 'delete', 'retry', 'ready', 'failed'];

    protected $fillable = ['ai_document_id', 'user_id', 'action', 'version'];

    protected $casts = ['user_id' => 'integer', 'version' => 'integer'];

    public static function log(AiDocument $doc, string $action, ?int $userId, ?int $version = null): void
    {
        static::create([
            'ai_document_id' => $doc->id,
            'user_id' => $userId,
            'action' => $action,
            'version' => $version,
        ]);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
