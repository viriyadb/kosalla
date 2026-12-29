<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Jam kerja SLA diatur Admin (uji gabungan): hari kerja, jam mulai/selesai, tanggal libur. */
return new class extends Migration {
    public function up(): void
    {
        Schema::table('sla_settings', function (Blueprint $table) {
            $table->json('work_days')->nullable();          // 0 = Minggu … 6 = Sabtu; null = Senin–Jumat
            $table->string('work_start', 5)->default('08:00');
            $table->string('work_end', 5)->default('17:00');
            $table->json('holidays')->nullable();           // ["2026-12-25", ...]
        });
    }

    public function down(): void
    {
        Schema::table('sla_settings', function (Blueprint $table) {
            $table->dropColumn(['work_days', 'work_start', 'work_end', 'holidays']);
        });
    }
};
