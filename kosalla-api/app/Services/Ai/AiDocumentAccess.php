<?php

namespace App\Services\Ai;

use App\Models\AiDocument;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Hak akses dokumen sumber AI (G4 §4.6):
 * - superadmin melihat & mengelola semua;
 * - pengelola tim (team-lead / engineer-manager aktif, Ruling R1) mengelola produk
 *   milik timnya dan organisasi yang meng-attach timnya;
 * - anggota tim lain hanya melihat dokumen timnya; customer tidak melihat apa pun.
 */
class AiDocumentAccess
{
    public const MANAGER_ROLES = ['team-lead', 'engineer-manager'];

    /** Tim aktif tempat user menjadi anggota aktif (peran apa pun). */
    public function teamIds(User $user): array
    {
        return $this->activeTeams($user, null);
    }

    /** Tim aktif tempat user menjadi pengelola aktif. */
    public function managedTeamIds(User $user): array
    {
        return $this->activeTeams($user, self::MANAGER_ROLES);
    }

    public function isManager(User $user): bool
    {
        return $this->isSuperadmin($user) || ($this->isStaff($user) && $this->managedTeamIds($user) !== []);
    }

    /** @return Builder<AiDocument> */
    public function visibleQuery(User $user): Builder
    {
        $query = AiDocument::query();

        if ($this->isSuperadmin($user)) {
            return $query;
        }

        $teamIds = $this->isStaff($user) ? $this->teamIds($user) : [];
        if ($teamIds === []) {
            return $query->whereRaw('1 = 0');
        }

        return $query->where(function (Builder $q) use ($teamIds) {
            $q->whereIn('master_product_id', $this->productIdsOf($teamIds))
                ->orWhereIn('organization_id', $this->organizationIdsOf($teamIds));
        });
    }

    public function canManage(User $user, int $productId, ?int $organizationId): bool
    {
        if ($this->isSuperadmin($user)) {
            return true;
        }

        $teamIds = $this->isStaff($user) ? $this->managedTeamIds($user) : [];
        if ($teamIds === [] || !in_array($productId, $this->productIdsOf($teamIds), true)) {
            return false;
        }

        return $organizationId === null || in_array($organizationId, $this->organizationIdsOf($teamIds), true);
    }

    /** @return array{products: list<array{id:int,name:string}>, organizations: list<array{id:int,name:string}>} */
    public function manageOptions(User $user): array
    {
        if ($this->isSuperadmin($user)) {
            $products = DB::table('master_products')->where('is_active', true);
            $organizations = DB::table('organizations')->whereNull('deleted_at');
        } else {
            $teamIds = $this->isStaff($user) ? $this->managedTeamIds($user) : [];
            if ($teamIds === []) {
                return ['products' => [], 'organizations' => []];
            }
            $products = DB::table('master_products')->whereIn('id', $this->productIdsOf($teamIds));
            $organizations = DB::table('organizations')->whereNull('deleted_at')
                ->whereIn('id', $this->organizationIdsOf($teamIds));
        }

        $rows = fn ($q) => $q->orderBy('name')->get(['id', 'name'])
            ->map(fn ($r) => ['id' => (int) $r->id, 'name' => (string) $r->name])->all();

        return ['products' => $rows($products), 'organizations' => $rows($organizations)];
    }

    private function activeTeams(User $user, ?array $roles): array
    {
        return DB::table('team_group_user')
            ->join('team_groups', 'team_groups.id', '=', 'team_group_user.team_group_id')
            ->where('team_group_user.user_id', $user->id)
            ->where('team_group_user.is_active', true)
            ->where('team_groups.is_active', true)
            ->when($roles !== null, fn ($q) => $q->whereIn('team_group_user.role', $roles))
            ->distinct()
            ->pluck('team_group_user.team_group_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    private function productIdsOf(array $teamIds): array
    {
        return DB::table('master_products')->whereIn('team_group_id', $teamIds)
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
    }

    private function organizationIdsOf(array $teamIds): array
    {
        return DB::table('organization_team_groups')->whereIn('team_group_id', $teamIds)
            ->pluck('organization_id')->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    private function isSuperadmin(User $user): bool
    {
        return (int) $user->master_role_id === 1;
    }

    private function isStaff(User $user): bool
    {
        return (int) $user->master_role_id === 2;
    }
}
