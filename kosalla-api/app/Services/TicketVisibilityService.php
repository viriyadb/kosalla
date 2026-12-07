<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Organisasi mana yang tiketnya boleh dilihat user.
 *
 * Aturan ini SALINAN aturan PortalTicketController::index/show
 * (organisation_attach_teams), dipakai export PDF:
 * - superadmin (1): semua organisasi.
 * - viriyastaff (2): kalau punya tim aktif → hanya organisasi yang meng-attach
 *   tim itu. Tanpa tim aktif → tidak dibatasi (fallback lama).
 * - peran lain: hanya organisasinya sendiri.
 */
class TicketVisibilityService
{
    /**
     * @return Collection<int,int>|null  null = tidak dibatasi
     */
    public function visibleOrganizationIds(User $user): ?Collection
    {
        $roleId = (int) $user->master_role_id;

        if ($roleId === 1) {
            return null;
        }

        if ($roleId === 2) {
            $teamIds = $user->teamGroups()
                ->wherePivot('is_active', true)
                ->pluck('team_groups.id');

            if ($teamIds->isEmpty()) {
                return null;
            }

            return DB::table('organization_team_groups')
                ->whereIn('team_group_id', $teamIds)
                ->pluck('organization_id')
                ->map(fn ($id) => (int) $id)
                ->unique()
                ->values();
        }

        return collect($user->organization_id ? [(int) $user->organization_id] : []);
    }

    public function canSeeOrganization(User $user, int $organizationId): bool
    {
        $ids = $this->visibleOrganizationIds($user);

        return $ids === null || $ids->contains($organizationId);
    }
}
