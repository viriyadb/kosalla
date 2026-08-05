<?php

namespace Tests\Feature\Service;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Services\NotificationRecipientService;
use Tests\Feature\ApiTestCase;

class NotificationRecipientServiceTest extends ApiTestCase
{
    private function service(): NotificationRecipientService
    {
        return app(NotificationRecipientService::class);
    }

    public function test_may_receive_rules(): void
    {
        $svc = $this->service();
        $org = Organization::factory()->create();
        $other = Organization::factory()->create();

        // Internal vendor roles (1 & 2) always may receive.
        $this->assertTrue($svc->mayReceive($this->userWithRole('superadmin'), $org->id));
        $this->assertTrue($svc->mayReceive($this->userWithRole('viriyastaff'), $org->id));

        // Customer staff only for their own org.
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $this->assertTrue($svc->mayReceive($cust, $org->id));
        $this->assertFalse($svc->mayReceive($cust, $other->id));
    }

    public function test_team_recipients_are_active_members_filtered_by_tenant(): void
    {
        $org = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);

        // Vendor member (role 2) -> always allowed.
        $vendor = $this->userWithRole('viriyastaff');
        $team->users()->attach($vendor->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Customer of the SAME org -> allowed.
        $sameOrgCust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $team->users()->attach($sameOrgCust->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Customer of a DIFFERENT org -> filtered out by mayReceive().
        $otherOrgCust = $this->userWithRole('custstaff', ['organization_id' => $otherOrg->id]);
        $team->users()->attach($otherOrgCust->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Inactive pivot member -> excluded.
        $inactive = $this->userWithRole('viriyastaff');
        $team->users()->attach($inactive->id, ['role' => 'engineer-staff', 'is_active' => false]);

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $ids = $this->service()->getTeamRecipientsForTicket($ticket)->pluck('id')->all();

        $this->assertEqualsCanonicalizing([$vendor->id, $sameOrgCust->id], $ids);
    }

    public function test_team_recipients_fallback_to_viriyastaff_when_org_has_no_team(): void
    {
        $org = Organization::factory()->create(); // no attached teams
        $v1 = $this->userWithRole('viriyastaff');
        $v2 = $this->userWithRole('viriyastaff');

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $ids = $this->service()->getTeamRecipientsForTicket($ticket)->pluck('id')->all();

        $this->assertEqualsCanonicalizing([$v1->id, $v2->id], $ids);
    }

    public function test_get_organization_users_scoped_by_org(): void
    {
        $org = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $a = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $b = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $this->userWithRole('custstaff', ['organization_id' => $otherOrg->id]);

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $ids = $this->service()->getOrganizationUsers($ticket)->pluck('id')->all();

        $this->assertEqualsCanonicalizing([$a->id, $b->id], $ids);
    }

    public function test_get_recipients_merges_team_and_org_users_uniquely(): void
    {
        $org = Organization::factory()->create();
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);

        // Vendor team member (not part of the org's user list).
        $vendor = $this->userWithRole('viriyastaff');
        $team->users()->attach($vendor->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Org customer who is ALSO a team member -> must be unique in output.
        $orgCust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $team->users()->attach($orgCust->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Org customer not on any team.
        $orgOnly = $this->userWithRole('custstaff', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $ids = $this->service()->getRecipientsForTicket($ticket, true)->pluck('id')->all();

        $this->assertEqualsCanonicalizing([$vendor->id, $orgCust->id, $orgOnly->id], $ids);
        // No duplicates even though $orgCust matched both team and org queries.
        $this->assertCount(3, $ids);

        // Team-only mode excludes org-only users.
        $teamOnly = $this->service()->getRecipientsForTicket($ticket, false)->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$vendor->id, $orgCust->id], $teamOnly);
    }
}
