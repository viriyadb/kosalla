<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Proyek customer (fitur 12 fase 2). Punya PM → tiket proyek masuk antrean
 * Distribusi Tiket PM; tanpa PM → divisi dari produk seperti biasa.
 */
class Project extends Model
{
    protected $fillable = ['organization_id', 'name', 'pm_user_id', 'is_active'];

    protected $casts = ['is_active' => 'boolean'];

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function pm(): BelongsTo
    {
        return $this->belongsTo(User::class, 'pm_user_id');
    }

    /** Divisi (team group) yang terlibat di proyek. */
    public function teamGroups(): BelongsToMany
    {
        return $this->belongsToMany(TeamGroup::class, 'project_team_groups', 'project_id', 'team_group_id');
    }
}
