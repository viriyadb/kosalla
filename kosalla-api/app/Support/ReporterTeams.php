<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Divisi aktif pelapor tiket internal, untuk tanda "Pelapor · <divisi>"
 * (detail tiket + daftar Tiket Internal). Banyak divisi digabung koma, urut nama.
 */
final class ReporterTeams
{
    /**
     * @param  array<int,int>  $userIds
     * @return array<int,string> user_id → "QA, Sol&Dev"; user tanpa divisi aktif tidak ada di hasil
     */
    public static function forUsers(array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }

        return DB::table('team_groups')
            ->join('team_group_user', 'team_group_user.team_group_id', '=', 'team_groups.id')
            ->whereIn('team_group_user.user_id', array_values(array_unique($userIds)))
            ->where('team_group_user.is_active', true)
            ->where('team_groups.is_active', true)
            ->orderBy('team_groups.name')
            ->get(['team_group_user.user_id', 'team_groups.name'])
            ->groupBy('user_id')
            ->map(fn ($rows) => $rows->pluck('name')->implode(', '))
            ->mapWithKeys(fn ($names, $id) => [(int) $id => $names])
            ->all();
    }
}
