<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Riwayat tiket (fitur 11 fase 2): satu baris per kejadian penting tiket
 * (dibuat, masuk divisi, PIC dipilih/diganti/menunggu, dilempar, ditutup,
 * dibuka kembali). TANPA FK constraint (kebijakan proyek) — integritas di
 * application layer.
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('ticket_events', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('ticket_id');
            $table->string('type', 40);
            $table->unsignedBigInteger('actor_id')->nullable(); // null = sistem
            $table->unsignedBigInteger('from_user_id')->nullable();
            $table->unsignedBigInteger('to_user_id')->nullable();
            $table->unsignedBigInteger('from_team_group_id')->nullable();
            $table->unsignedBigInteger('to_team_group_id')->nullable();
            $table->string('reason', 100)->nullable();
            $table->text('note')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['ticket_id', 'id'], 'ticket_events_ticket_idx');
            // "Terakhir dapat tiket" per user (pemilih PIC otomatis).
            $table->index(['to_user_id', 'type', 'created_at'], 'ticket_events_to_user_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ticket_events');
    }
};
