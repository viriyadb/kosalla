<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tiket Internal ke RND: penanda tiket internal + produk Viriya-nya,
 * penanda produk internal di master_products, dan penanda tim tujuan
 * tiket internal di team_groups (maksimal satu yang bernilai true).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->boolean('is_internal')->default(false);
            $table->unsignedBigInteger('master_product_id')->nullable();
            $table->index('is_internal', 'tickets_is_internal_idx');
            $table->foreign('master_product_id')->references('id')->on('master_products')->nullOnDelete();
        });

        Schema::table('master_products', function (Blueprint $table) {
            $table->boolean('is_internal_product')->default(false);
        });

        Schema::table('team_groups', function (Blueprint $table) {
            $table->boolean('is_internal_target')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('team_groups', function (Blueprint $table) {
            $table->dropColumn('is_internal_target');
        });

        Schema::table('master_products', function (Blueprint $table) {
            $table->dropColumn('is_internal_product');
        });

        Schema::table('tickets', function (Blueprint $table) {
            $table->dropForeign(['master_product_id']);
            $table->dropIndex('tickets_is_internal_idx');
            $table->dropColumn(['is_internal', 'master_product_id']);
        });
    }
};
