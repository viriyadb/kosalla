<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Lonceng notifikasi (fitur 16 fase 2): tabel bawaan Laravel database notifications. */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('type');
            $table->morphs('notifiable');
            $table->json('data');
            $table->timestamp('read_at')->nullable();
            $table->timestamps();

            $table->index(['notifiable_type', 'notifiable_id', 'read_at']);
            $table->index('created_at');
        });

        // Urutan sisip: beberapa lonceng bisa tercatat di detik yang sama,
        // jadi "terbaru dulu" diurut dengan kolom ini (Postgres).
        \Illuminate\Support\Facades\DB::statement('ALTER TABLE notifications ADD COLUMN seq BIGSERIAL');
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
    }
};
