<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Revisi pasca-E2E B3: batas hari kerja sebelum pengingat "Masih kami kerjakan". */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sla_settings', function (Blueprint $table) {
            $table->unsignedTinyInteger('hold_reminder_days')->default(1);
        });
    }

    public function down(): void
    {
        Schema::table('sla_settings', function (Blueprint $table) {
            $table->dropColumn('hold_reminder_days');
        });
    }
};
