<?php

namespace App\Services;

use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Siapa boleh melihat tiket mana (dipakai daftar, detail, riwayat, kandidat PIC).
 *
 * - superadmin (1): semua tiket.
 * - viriyastaff (2): hanya tiket organisasi yang timnya (keanggotaan aktif)
 *   di-attach; tanpa tim aktif → tidak ada tiket. Pengecualian per tiket:
 *   PM proyek tiket (fitur 12). Disebut di catatan (fitur 14) TIDAK memberi akses:
 *   yang bisa disebut hanya orang yang sudah boleh melihat tiket.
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

        if ($ticket->is_internal) {
            return $this->canViewInternal($user, $ticket);
        }

        if ($roleId === 2) {
            $orgIds = $this->staffOrgIds($user);

            return $orgIds === null
                || in_array((int) $ticket->organization_id, $orgIds, true)
                || $this->isProjectPm($user, $ticket);
        }

        return $user->organization_id && (int) $ticket->organization_id === (int) $user->organization_id;
    }

    /**
     * Tiket internal (ke tim tujuan internal / RND): pelapor, rekan satu
     * divisi pelapor, dan anggota tim tujuan. Aturan organisasi tiket customer,
     * PM proyek, dan CEO tidak berlaku. Superadmin sudah lolos di canView.
     */
    public function canViewInternal(User $user, Ticket $ticket): bool
    {
        if ((int) $user->master_role_id === 1) {
            return true;
        }
        if ((int) $user->master_role_id !== 2) {
            return false;
        }
        if ((int) $ticket->created_by === (int) $user->id) {
            return true;
        }
        $mine = $this->internalTeamIds($user);
        if ($ticket->team_group_id && in_array((int) $ticket->team_group_id, $mine, true)) {
            return true;
        }
        $reporter = User::find($ticket->created_by);

        return $reporter !== null && array_intersect($mine, $this->internalTeamIds($reporter)) !== [];
    }

    /**
     * Team Group aktif user ("divisi saya" untuk tiket internal).
     *
     * @return array<int,int>
     */
    public function internalTeamIds(User $user): array
    {
        return $user->teamGroups()
            ->wherePivot('is_active', true)
            ->pluck('team_groups.id')
            ->map(fn ($id) => (int) $id)
            ->all();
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
