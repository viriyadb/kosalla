<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * G4 §4.4: rekap harian topik masalah per organisasi × produk. `user_article_id` =
 * draf artikel yang dibuat dari topik (alur wizard KB, Ruling R5).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_topics', function (Blueprint $table) {
            $table->id();
            $table->date('recap_date');
            $table->foreignId('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('master_product_id')->nullable()->constrained('master_products')->nullOnDelete();
            $table->string('label', 120);
            $table->unsignedInteger('approx_count');
            $table->json('ticket_ids');
            $table->foreignId('user_article_id')->nullable()->constrained('user_articles')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->index(['recap_date', 'organization_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_topics');
    }
};
