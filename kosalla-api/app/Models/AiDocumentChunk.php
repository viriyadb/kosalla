<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Potongan dokumen AI. Kolom `embedding` (pgvector) ditulis/dibaca lewat SQL mentah. */
class AiDocumentChunk extends Model
{
    public $timestamps = false;

    protected $fillable = ['ai_document_id', 'version', 'page', 'chunk_index', 'content'];

    protected $hidden = ['embedding'];

    protected $casts = ['version' => 'integer', 'page' => 'integer', 'chunk_index' => 'integer'];
}
