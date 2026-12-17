<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** G4 §3.5: hitungan pemakaian AI per hari × organisasi × fitur (tanpa isi pertanyaan). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_usage_daily', function (Blueprint $table) {
            $table->id();
            $table->date('date');
            $table->foreignId('organization_id')->nullable()->constrained('organizations')->cascadeOnDelete();
            $table->string('feature', 20);
            $table->unsignedInteger('count')->default(0);
            $table->unsignedInteger('unanswered')->default(0);
            $table->timestamps();
            $table->unique(['date', 'organization_id', 'feature']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_usage_daily');
    }
};
