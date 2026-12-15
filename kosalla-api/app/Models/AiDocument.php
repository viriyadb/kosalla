<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Dokumen sumber AI (G4 fitur 27). `version` = unggahan terakhir,
 * `active_version` = versi yang potongannya dipakai pencarian (0 = belum pernah siap).
 */
class AiDocument extends Model
{
    use SoftDeletes;

    public const AUDIENCES = ['staff', 'customer'];

    public const STATUSES = ['processing', 'ready', 'failed'];

    public const MAX_PAGES = 500;

    protected $fillable = [
        'master_product_id', 'organization_id', 'audience', 'original_name', 'mime', 'size', 'path',
        'version', 'active_version', 'status', 'pages', 'error', 'uploaded_by',
    ];

    protected $attributes = [
        'audience' => 'staff',
        'status' => 'processing',
        'version' => 1,
        'active_version' => 0,
    ];

    protected $casts = [
        'master_product_id' => 'integer',
        'organization_id' => 'integer',
        'size' => 'integer',
        'version' => 'integer',
        'active_version' => 'integer',
        'pages' => 'integer',
        'uploaded_by' => 'integer',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(MasterProduct::class, 'master_product_id');
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function chunks(): HasMany
    {
        return $this->hasMany(AiDocumentChunk::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(AiDocumentEvent::class);
    }
}
