<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** G4 §4.5: ringkasan AI tiket (khusus staf) + jumlah pesan saat dibuat. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ticket_ai_summaries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ticket_id')->constrained('tickets')->cascadeOnDelete();
            $table->text('masalah');
            $table->text('sudah_dicoba');
            $table->text('posisi');
            $table->unsignedInteger('message_count');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->index(['ticket_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ticket_ai_summaries');
    }
};
