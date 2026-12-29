<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** SLA dua arah (fitur 18 fase 2): target diatur Admin + tanda "masih kami kerjakan". */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('sla_settings', function (Blueprint $table) {
            $table->id();
            $table->unsignedSmallInteger('viriya_value')->default(4);
            $table->string('viriya_unit', 8)->default('jam');
            $table->unsignedSmallInteger('customer_value')->default(3);
            $table->string('customer_unit', 8)->default('hari');
            $table->boolean('business_hours')->default(true);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('ticket_comments', function (Blueprint $table) {
            $table->boolean('sla_hold')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('ticket_comments', function (Blueprint $table) {
            $table->dropColumn('sla_hold');
        });
        Schema::dropIfExists('sla_settings');
    }
};
