<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** G4 §4.2: pesan percakapan Asisten (isi hanya di sini, tidak di log pemakaian). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assistant_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assistant_conversation_id')->constrained('assistant_conversations')->cascadeOnDelete();
            $table->string('role', 10);
            $table->text('content');
            $table->json('sources')->nullable();
            $table->boolean('unanswered')->default(false);
            $table->boolean('blocked')->default(false);
            $table->string('feedback', 12)->nullable();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_messages');
    }
};
