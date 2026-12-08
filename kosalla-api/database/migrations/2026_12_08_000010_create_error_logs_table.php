<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Admin → Log Error: error server + database (30 hari) dan catatan siapa yang mengunduh. */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('error_logs', function (Blueprint $table) {
            $table->id();
            $table->string('ref', 12)->index();
            $table->string('kind', 12);                 // server | database
            $table->string('class', 150);
            $table->text('message');
            $table->string('location', 255);            // app/...php:36
            $table->string('page', 255);                // POST /api/admin/contracts
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->string('user_label', 255)->nullable();
            $table->json('fields')->nullable();         // nama isian saja, tanpa nilai
            $table->text('trace')->nullable();
            $table->timestamp('created_at')->index();
        });

        Schema::create('error_log_downloads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('file', 255);
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('error_log_downloads');
        Schema::dropIfExists('error_logs');
    }
};
