<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Artikel Knowledge Base (tabel kb_articles). Model minimal untuk relasi
 * kartu artikel di balasan tiket (fitur 21 fase 2); CRUD KB tetap lewat
 * controller yang sudah ada.
 */
class KbArticle extends Model
{
    protected $table = 'kb_articles';

    protected $casts = ['published_at' => 'datetime'];

    public function product(): BelongsTo
    {
        return $this->belongsTo(MasterProduct::class, 'product_id');
    }
}
