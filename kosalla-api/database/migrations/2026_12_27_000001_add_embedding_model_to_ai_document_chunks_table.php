<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Catat model embedding yang membuat tiap potongan dokumen AI (cara ROSA). Vektor dari
 * model yang berbeda tidak bisa dibandingkan dan kesalahannya tidak memunculkan error apa
 * pun; dengan kolom ini potongan yang harus dibuat ulang setelah model diganti bisa dikenali.
 * Null = potongan lama dari sebelum kolom ini ada.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_document_chunks', function (Blueprint $table) {
            $table->string('embedding_model', 150)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('ai_document_chunks', function (Blueprint $table) {
            $table->dropColumn('embedding_model');
        });
    }
};
