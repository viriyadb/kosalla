<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Lampiran sementara (fitur 8 Persentase upload): file sudah terunggah tapi
 * belum ditautkan ke tiket/balasan. Sengaja tabel terpisah dari
 * ticket_attachments supaya tidak pernah ikut tampil di query lampiran.
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('pending_uploads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('original_name', 255);
            $table->string('path', 500); // disk local (privat)
            $table->string('mime_type', 150)->nullable();
            $table->unsignedBigInteger('size')->default(0);
            $table->timestamps();

            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pending_uploads');
    }
};
