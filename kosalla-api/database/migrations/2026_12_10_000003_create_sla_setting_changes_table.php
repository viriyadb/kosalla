<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Revisi pasca-E2E B12: riwayat perubahan pengaturan SLA (satu baris per simpan yang mengubah sesuatu). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sla_setting_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->json('changes');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sla_setting_changes');
    }
};
