<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * G4 §4.2: percakapan Asisten AI. Kanal `portal` (nanti `whatsapp`).
 * Tanpa tiket → dihapus setelah 90 hari; yang jadi tiket disimpan bersama tiket.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assistant_conversations', function (Blueprint $table) {
            $table->id();
            $table->string('channel', 20)->default('portal');
            $table->foreignId('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('outcome', 20)->nullable();
            $table->foreignId('ticket_id')->nullable()->constrained('tickets')->nullOnDelete();
            $table->timestamps();
            $table->index(['organization_id', 'outcome']);
            $table->index('ticket_id');
            $table->index('updated_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_conversations');
    }
};
