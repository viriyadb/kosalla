<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Sisipkan artikel KB di balasan (fitur 21 fase 2). */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('ticket_comment_articles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ticket_id')->constrained('tickets')->cascadeOnDelete();
            $table->foreignId('ticket_comment_id')->constrained('ticket_comments')->cascadeOnDelete();
            $table->foreignId('kb_article_id')->constrained('kb_articles')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['ticket_comment_id', 'kb_article_id']);
            $table->index(['kb_article_id', 'ticket_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ticket_comment_articles');
    }
};
