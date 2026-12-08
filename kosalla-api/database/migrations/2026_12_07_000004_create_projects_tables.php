<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Routing via PM (fitur 12 fase 2): data proyek customer (diatur Admin),
 * divisi yang terlibat, dan tautan tiket ke proyek. Kolom teks lama
 * tickets.project dibiarkan. TANPA FK constraint (kebijakan proyek).
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('organization_id');
            $table->string('name', 150);
            $table->unsignedBigInteger('pm_user_id')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['organization_id', 'name'], 'projects_org_name_unique');
            $table->index('pm_user_id', 'projects_pm_idx');
        });

        Schema::create('project_team_groups', function (Blueprint $table) {
            $table->unsignedBigInteger('project_id');
            $table->unsignedBigInteger('team_group_id');
            $table->primary(['project_id', 'team_group_id']);
        });

        Schema::table('tickets', function (Blueprint $table) {
            $table->unsignedBigInteger('project_id')->nullable();
            $table->index(['project_id', 'team_group_id'], 'tickets_project_idx');
        });
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropIndex('tickets_project_idx');
            $table->dropColumn('project_id');
        });
        Schema::dropIfExists('project_team_groups');
        Schema::dropIfExists('projects');
    }
};
