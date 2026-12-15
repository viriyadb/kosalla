<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** G4 §4.6: dokumen sumber AI (hanya untuk AI; customer tidak pernah mengunduh). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('master_product_id')->constrained('master_products')->cascadeOnDelete();
            $table->foreignId('organization_id')->nullable()->constrained('organizations')->cascadeOnDelete();
            $table->string('audience', 10)->default('staff');
            $table->string('original_name');
            $table->string('mime', 150);
            $table->unsignedBigInteger('size');
            $table->string('path');
            $table->unsignedInteger('version')->default(1);
            $table->unsignedInteger('active_version')->default(0);
            $table->string('status', 12)->default('processing');
            $table->unsignedInteger('pages')->nullable();
            $table->string('error')->nullable();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['master_product_id', 'organization_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_documents');
    }
};
