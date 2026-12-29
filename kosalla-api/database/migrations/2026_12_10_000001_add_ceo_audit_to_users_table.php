<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Revisi pasca-E2E B9a: siapa & kapan role CEO terakhir diubah. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('ceo_changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('ceo_changed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('ceo_changed_by');
            $table->dropColumn('ceo_changed_at');
        });
    }
};
