<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Pengingat kontrak (fitur 20 fase 2): catatan tindak lanjut per kontrak. */
return new class extends Migration {
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->string('followup_status', 30)->nullable();
            $table->text('followup_note')->nullable();
            $table->timestamp('followup_at')->nullable();
            $table->foreignId('followup_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('followup_by');
            $table->dropColumn(['followup_status', 'followup_note', 'followup_at']);
        });
    }
};
