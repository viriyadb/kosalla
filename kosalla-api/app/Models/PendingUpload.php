<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Lampiran sementara milik user, disimpan di disk `local` (privat) sampai
 * ditautkan ke tiket/balasan atau dibersihkan otomatis.
 */
class PendingUpload extends Model
{
    public const DISK = 'local';

    protected $fillable = [
        'user_id',
        'original_name',
        'path',
        'mime_type',
        'size',
    ];

    protected $casts = [
        'size' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
