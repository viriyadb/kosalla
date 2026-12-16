<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Topik masalah hasil rekap harian (G4 fitur 25), per organisasi × produk. */
class AiTopic extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['recap_date', 'organization_id', 'master_product_id', 'label', 'approx_count', 'ticket_ids', 'user_article_id'];

    protected $casts = [
        'recap_date' => 'date',
        'organization_id' => 'integer',
        'master_product_id' => 'integer',
        'approx_count' => 'integer',
        'ticket_ids' => 'array',
        'user_article_id' => 'integer',
    ];

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(MasterProduct::class, 'master_product_id');
    }
}
