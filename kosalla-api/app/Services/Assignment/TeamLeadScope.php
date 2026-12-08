<?php

namespace App\Services\Assignment;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Wewenang Team Lead atas anggota divisinya (fitur 10 fase 2): ketersediaan
 * dan pengalihan tiket aktif. Superadmin boleh untuk divisi mana pun.
 */
class TeamLeadScope
{
    public const FORBIDDEN = 'Hanya Team Lead divisi ini yang boleh mengatur ketersediaan anggotanya.';

    /** Divisi aktif tempat $user menjadi Team Lead aktif, urut id. */
    public function ledTeamIds(User $user): array
    {
        return DB::table('team_group_user')
            ->join('team_groups', 'team_groups.id', '=', 'team_group_user.team_group_id')
            ->where('team_group_user.user_id', $user->id)
            ->where('team_group_user.role', 'team-lead')
            ->where('team_group_user.is_active', true)
            ->where('team_groups.is_active', true)
            ->orderBy('team_group_user.team_group_id')
            ->distinct()
            ->pluck('team_group_user.team_group_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /** Divisi yang boleh dikelola: superadmin semua divisi aktif, lainnya divisi yang dipimpin. */
    public function manageableTeamIds(User $user): array
    {
        if ($this->isSuperadmin($user)) {
            return DB::table('team_groups')->where('is_active', true)->orderBy('id')->pluck('id')->map(fn ($id) => (int) $id)->all();
        }

        return $this->isStaff($user) ? $this->ledTeamIds($user) : [];
    }

    /** $actor boleh mengelola $userId dalam divisi $teamId (anggota aktif divisi aktif). */
    public function canManageMember(User $actor, int $teamId, int $userId): bool
    {
        if (!in_array($teamId, $this->manageableTeamIds($actor), true)) {
            return false;
        }

        return DB::table('team_group_user')
            ->where('team_group_id', $teamId)
            ->where('user_id', $userId)
            ->where('is_active', true)
            ->exists();
    }

    public function isStaff(User $user): bool
    {
        return in_array((int) $user->master_role_id, [1, 2], true);
    }

    public function isSuperadmin(User $user): bool
    {
        return (int) $user->master_role_id === 1;
    }
}
