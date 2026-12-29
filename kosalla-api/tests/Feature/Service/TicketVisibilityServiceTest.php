<?php

namespace Tests\Feature\Service;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use App\Services\TicketVisibilityService;
use Tests\Feature\ApiTestCase;

/**
 * Aturan lihat organisasi untuk export PDF — harus sama dengan
 * PortalTicketController::index/show (organisation_attach_teams).
 */
class TicketVisibilityServiceTest extends ApiTestCase
{
    private function service(): TicketVisibilityService
    {
        return app(TicketVisibilityService::class);
    }

    private function staffInTeamAttachedTo(Organization $org, bool $memberActive = true): User
    {
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);
        $staff = $this->userWithRole('viriyastaff');
        $team->users()->attach($staff->id, ['role' => 'engineer-staff', 'is_active' => $memberActive]);

        return $staff;
    }

    public function test_superadmin_is_not_limited(): void
    {
        $admin = $this->userWithRole('superadmin');
        $org = Organization::factory()->create();

        $this->assertNull($this->service()->visibleOrganizationIds($admin));
        $this->assertTrue($this->service()->canSeeOrganization($admin, $org->id));
    }

    /** Sama dengan TicketAccessService (ACC 2026-11-25 (b)): tanpa tim aktif → tidak ada organisasi. */
    public function test_staf_tanpa_tim_tidak_melihat_organisasi_mana_pun(): void
    {
        $staff = $this->userWithRole('viriyastaff');
        $org = Organization::factory()->create();

        $ids = $this->service()->visibleOrganizationIds($staff);
        $this->assertNotNull($ids);
        $this->assertSame([], $ids->all());
        $this->assertFalse($this->service()->canSeeOrganization($staff, $org->id));
    }

    public function test_ceo_tidak_dibatasi_walau_tanpa_tim(): void
    {
        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        $org = Organization::factory()->create();

        $this->assertNull($this->service()->visibleOrganizationIds($ceo));
        $this->assertTrue($this->service()->canSeeOrganization($ceo, $org->id));
    }

    public function test_hasilnya_sama_dengan_aturan_akses_tiket(): void
    {
        $orgA = Organization::factory()->create();
        $access = app(\App\Services\TicketAccessService::class);

        foreach ([
            $this->userWithRole('viriyastaff'),
            $this->userWithRole('viriyastaff', ['is_ceo' => true]),
            $this->staffInTeamAttachedTo($orgA),
            $this->staffInTeamAttachedTo($orgA, false),
        ] as $user) {
            $this->assertSame(
                $access->staffOrgIds($user),
                $this->service()->visibleOrganizationIds($user)?->all(),
            );
        }
    }

    public function test_staff_with_active_team_only_sees_attached_organizations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staff = $this->staffInTeamAttachedTo($orgA);

        $this->assertSame([$orgA->id], $this->service()->visibleOrganizationIds($staff)->all());
        $this->assertTrue($this->service()->canSeeOrganization($staff, $orgA->id));
        $this->assertFalse($this->service()->canSeeOrganization($staff, $orgB->id));
    }

    public function test_keanggotaan_nonaktif_dihitung_tanpa_tim(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staff = $this->staffInTeamAttachedTo($orgA, false);

        $this->assertSame([], $this->service()->visibleOrganizationIds($staff)->all());
        $this->assertFalse($this->service()->canSeeOrganization($staff, $orgA->id));
        $this->assertFalse($this->service()->canSeeOrganization($staff, $orgB->id));
    }

    public function test_customer_only_sees_own_organization(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $cust = $this->userWithRole('custstaff', ['organization_id' => $orgA->id]);

        $this->assertSame([$orgA->id], $this->service()->visibleOrganizationIds($cust)->all());
        $this->assertTrue($this->service()->canSeeOrganization($cust, $orgA->id));
        $this->assertFalse($this->service()->canSeeOrganization($cust, $orgB->id));
    }
}
