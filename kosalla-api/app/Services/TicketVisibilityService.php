<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Organisasi mana yang tiketnya boleh dilihat user.
 *
 * Dipakai laporan PDF, Percakapan Asisten, dan Topik masalah. Untuk
 * viriyastaff aturannya DIAMBIL dari TicketAccessService::staffOrgIds,
 * supaya tidak pernah berbeda dari daftar/detail tiket:
 * - superadmin (1): semua organisasi.
 * - viriyastaff (2): CEO → tidak dibatasi; punya tim aktif → hanya organisasi
 *   yang meng-attach tim itu; tanpa tim aktif → tidak ada organisasi
 *   (ACC 2026-11-25 (b); dulu di sini: tidak dibatasi).
 * - peran lain: hanya organisasinya sendiri.
 */
class TicketVisibilityService
{
    public function __construct(private TicketAccessService $access) {}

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
            $ids = $this->access->staffOrgIds($user);

            return $ids === null ? null : collect($ids);
        }

        return collect($user->organization_id ? [(int) $user->organization_id] : []);
    }

    public function canSeeOrganization(User $user, int $organizationId): bool
    {
        $ids = $this->visibleOrganizationIds($user);

        return $ids === null || $ids->contains($organizationId);
    }
}
