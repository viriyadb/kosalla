<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** G4 fitur 22: riwayat nyala/mati AI (global, fitur, organisasi). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_setting_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('scope', 20); // global | feature | organization
            $table->foreignId('organization_id')->nullable()->constrained('organizations')->cascadeOnDelete();
            $table->string('field', 40);
            $table->string('from', 20);
            $table->string('to', 20);
            $table->timestamps();
            $table->index(['scope', 'organization_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_setting_changes');
    }
};
