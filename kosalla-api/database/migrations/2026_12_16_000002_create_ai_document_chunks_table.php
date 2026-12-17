<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * G4 §4.6: potongan dokumen ±800 karakter per versi + embedding pgvector.
 * Dimensi mengikuti AI_EMBED_DIM saat migrasi dijalankan.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS vector');

        Schema::create('ai_document_chunks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ai_document_id')->constrained('ai_documents')->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->unsignedInteger('page');
            $table->unsignedInteger('chunk_index');
            $table->text('content');
            $table->index(['ai_document_id', 'version']);
        });

        $dim = (int) config('ai.embed_dim', 1024);
        DB::statement("ALTER TABLE ai_document_chunks ADD COLUMN embedding vector({$dim}) NOT NULL");
        DB::statement('CREATE INDEX ai_document_chunks_embedding_hnsw ON ai_document_chunks USING hnsw (embedding vector_cosine_ops)');
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_document_chunks');
    }
};
