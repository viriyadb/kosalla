<?php

namespace App\Services;

use App\Models\Ticket;
use App\Models\User;
use App\Services\Mention\MentionService;
use Illuminate\Support\Facades\DB;

/**
 * Siapa boleh melihat tiket mana (dipakai daftar, detail, riwayat, kandidat PIC).
 *
 * - superadmin (1): semua tiket.
 * - viriyastaff (2): hanya tiket organisasi yang timnya (keanggotaan aktif)
 *   di-attach; tanpa tim aktif → tidak ada tiket. Pengecualian per tiket:
 *   PM proyek tiket (fitur 12) dan rekan yang disebut di tiket (fitur 14).
 *   CEO (users.is_ceo, fitur 15): semua tiket.
 * - selain itu (custstaff): hanya tiket organisasinya sendiri.
 */
class TicketAccessService
{
    /**
     * Organisasi yang boleh dilihat viriyastaff. null = tidak dibatasi
     * (bukan viriyastaff).
     *
     * @return array<int,int>|null
     */
    public function staffOrgIds(User $user): ?array
    {
        if ((int) $user->master_role_id !== 2 || $user->isCeo()) {
            // CEO (fitur 15): semua organisasi, tidak dibatasi tim.
            return null;
        }

        $teamIds = $user->teamGroups()
            ->wherePivot('is_active', true)
            ->pluck('team_groups.id');

        if ($teamIds->isEmpty()) {
            // Paket penugasan (ACC 2026-11-25 (b)): viriyastaff tanpa tim
            // aktif TIDAK melihat tiket apa pun. Dulu: tidak dibatasi.
            return [];
        }

        return DB::table('organization_team_groups')
            ->whereIn('team_group_id', $teamIds)
            ->pluck('organization_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
    }

    public function canView(User $user, Ticket $ticket): bool
    {
        $roleId = (int) $user->master_role_id;

        if ($roleId === 1) {
            return true;
        }

        if ($roleId === 2) {
            $orgIds = $this->staffOrgIds($user);

            return $orgIds === null
                || in_array((int) $ticket->organization_id, $orgIds, true)
                || $this->isProjectPm($user, $ticket)
                || app(MentionService::class)->isMentioned($user, $ticket);
        }

        return $user->organization_id && (int) $ticket->organization_id === (int) $user->organization_id;
    }

    /**
     * PM proyek tiket ini (fitur 12): boleh membuka tiket proyeknya walau
     * timnya tidak di-attach ke organisasi customer.
     */
    public function isProjectPm(User $user, Ticket $ticket): bool
    {
        return $ticket->project_id
            && DB::table('projects')->where('id', $ticket->project_id)->where('pm_user_id', $user->id)->exists();
    }

    public function isStaff(User $user): bool
    {
        return in_array((int) $user->master_role_id, [1, 2], true);
    }
}
