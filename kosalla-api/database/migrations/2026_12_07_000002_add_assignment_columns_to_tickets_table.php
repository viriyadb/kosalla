<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PIC otomatis (fitur 9 fase 2):
 * - assigned_at: kapan PIC sekarang menerima tiket.
 * - assignment_waiting_since: terisi saat tiket menunggu PIC (tidak ada
 *   anggota divisi yang tersedia). Sweep HANYA mengambil tiket dengan kolom ini
 *   terisi, jadi tiket lama tidak pernah tersentuh sweep.
 * Aditif, tanpa FK, tanpa ubah data.
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->timestamp('assigned_at')->nullable();
            $table->timestamp('assignment_waiting_since')->nullable();
            $table->index('assignment_waiting_since', 'tickets_assignment_waiting_idx');
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropIndex('tickets_assignment_waiting_idx');
            $table->dropColumn(['assigned_at', 'assignment_waiting_since']);
        });
    }
};
