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

    public function test_staff_without_team_falls_back_to_all_organizations(): void
    {
        $staff = $this->userWithRole('viriyastaff');
        $org = Organization::factory()->create();

        $this->assertNull($this->service()->visibleOrganizationIds($staff));
        $this->assertTrue($this->service()->canSeeOrganization($staff, $org->id));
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

    public function test_staff_with_inactive_membership_falls_back_to_all(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staff = $this->staffInTeamAttachedTo($orgA, false);

        $this->assertNull($this->service()->visibleOrganizationIds($staff));
        $this->assertTrue($this->service()->canSeeOrganization($staff, $orgB->id));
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
