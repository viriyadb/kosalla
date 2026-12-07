<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Ketersediaan PIC (fitur 10 fase 2): periode "tidak tersedia s.d. tanggal".
 * Aktif selama ended_at kosong dan until_date >= hari ini (Asia/Jakarta).
 * TANPA FK constraint (kebijakan proyek) — integritas di application layer.
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('user_unavailabilities', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->date('until_date');
            $table->string('reason', 30);
            $table->string('note', 500)->nullable();
            $table->unsignedBigInteger('created_by')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->unsignedBigInteger('ended_by')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'ended_at', 'until_date'], 'user_unavailabilities_active_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_unavailabilities');
    }
};
