<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Jam pengerjaan tiket: lama pengerjaan (menit) yang diisi staf sebelum tiket
 * ditutup, beserta tanggal, catatan, dan pengisi terakhirnya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->unsignedInteger('work_minutes')->nullable();
            $table->date('work_date')->nullable();
            $table->string('work_note', 500)->nullable();
            $table->foreignId('work_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('work_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('work_by');
            $table->dropColumn(['work_minutes', 'work_date', 'work_note', 'work_at']);
        });
    }
};
