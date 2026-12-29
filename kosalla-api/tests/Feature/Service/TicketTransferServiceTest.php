<?php

namespace Tests\Feature\Service;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Services\TicketTransferService;
use Tests\Feature\ApiTestCase;

class TicketTransferServiceTest extends ApiTestCase
{
    private function service(): TicketTransferService
    {
        return app(TicketTransferService::class);
    }

    private function makeLead(TeamGroup $team): User
    {
        $lead = $this->userWithRole('viriyastaff');
        $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        return $lead;
    }

    public function test_current_handling_team_ids_derived_from_lead_pivot(): void
    {
        $org = Organization::factory()->create();
        $teamA = TeamGroup::factory()->create(['is_active' => true]);
        // Tim penanganan turunan hanya dihitung bila di-attach ke org tiket.
        $org->teamGroups()->attach($teamA->id);
        $lead = $this->makeLead($teamA);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => null,
            'assigned_to' => $lead->id,
        ]);

        $this->assertSame([$teamA->id], $this->service()->currentHandlingTeamIds($ticket));
        $this->assertSame($teamA->name, $this->service()->currentHandlingTeamName($ticket));
    }

    public function test_current_handling_uses_team_group_id_when_set(): void
    {
        $org = Organization::factory()->create();
        $teamA = TeamGroup::factory()->create(['is_active' => true]);
        $lead = $this->makeLead($teamA);
        $teamB = TeamGroup::factory()->create(['is_active' => true]);

        // team_group_id explicitly set -> that wins over the assigned lead's teams.
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => $teamB->id,
            'assigned_to' => $lead->id,
        ]);

        $this->assertSame([$teamB->id], $this->service()->currentHandlingTeamIds($ticket));
    }

    public function test_current_handling_team_name_dash_when_none(): void
    {
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => null,
            'assigned_to' => null,
        ]);

        $this->assertSame([], $this->service()->currentHandlingTeamIds($ticket));
        $this->assertSame('-', $this->service()->currentHandlingTeamName($ticket));
    }

    public function test_can_transfer_rules(): void
    {
        $org = Organization::factory()->create();
        $teamA = TeamGroup::factory()->create(['is_active' => true]);
        // Tim penanganan turunan hanya dihitung bila di-attach ke org tiket.
        $org->teamGroups()->attach($teamA->id);
        $lead = $this->makeLead($teamA);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => null,
            'assigned_to' => $lead->id,
        ]);

        $svc = $this->service();

        // Superadmin (role 1) always may transfer.
        $this->assertTrue($svc->canTransfer($this->userWithRole('superadmin'), $ticket));

        // Viriyastaff (role 2) who is an active lead of a handling team -> yes.
        $this->assertTrue($svc->canTransfer($lead->fresh(), $ticket));

        // Viriyastaff who is not a lead of any handling team -> no.
        $this->assertFalse($svc->canTransfer($this->userWithRole('viriyastaff'), $ticket));

        // Customer staff (role 3) -> no.
        $this->assertFalse($svc->canTransfer($this->userWithRole('custstaff'), $ticket));
    }

    public function test_targets_exclude_current_team_and_flag_lead(): void
    {
        $org = Organization::factory()->create();

        $teamA = TeamGroup::factory()->create(['is_active' => true, 'name' => 'Alpha']);
        $teamB = TeamGroup::factory()->create(['is_active' => true, 'name' => 'Bravo']);
        $teamC = TeamGroup::factory()->create(['is_active' => true, 'name' => 'Charlie']);

        $org->teamGroups()->attach([$teamA->id, $teamB->id, $teamC->id]);

        $lead = $this->makeLead($teamA);    // teamA is the current handling team
        $this->makeLead($teamB);            // teamB has a lead
        // teamC intentionally has no lead

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => null,
            'assigned_to' => $lead->id,
        ]);

        $targets = collect($this->service()->targetsFor($ticket));

        // Current handling team (Alpha) is excluded.
        $this->assertEqualsCanonicalizing([$teamB->id, $teamC->id], $targets->pluck('id')->all());

        $this->assertTrue($targets->firstWhere('id', $teamB->id)['has_lead']);
        $this->assertFalse($targets->firstWhere('id', $teamC->id)['has_lead']);
    }

    public function test_resolve_valid_target(): void
    {
        $org = Organization::factory()->create();

        $teamA = TeamGroup::factory()->create(['is_active' => true]);
        $teamB = TeamGroup::factory()->create(['is_active' => true]);
        $inactive = TeamGroup::factory()->create(['is_active' => false]);
        $unattached = TeamGroup::factory()->create(['is_active' => true]);

        $org->teamGroups()->attach([$teamA->id, $teamB->id, $inactive->id]);

        $lead = $this->makeLead($teamA);
        $leadB = $this->makeLead($teamB);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id' => null,
            'assigned_to' => $lead->id,
        ]);

        $svc = $this->service();

        // Valid: attached, active, not the current handling team.
        $resolved = $svc->resolveValidTarget($ticket, $teamB->id);
        $this->assertNotNull($resolved);
        $this->assertSame($teamB->id, $resolved->id);

        // Current handling team -> null.
        $this->assertNull($svc->resolveValidTarget($ticket, $teamA->id));
        // Inactive -> null.
        $this->assertNull($svc->resolveValidTarget($ticket, $inactive->id));
        // Not attached to the org -> null.
        $this->assertNull($svc->resolveValidTarget($ticket, $unattached->id));

        // resolveLead returns the active team-lead of the target team.
        $this->assertSame($leadB->id, $svc->resolveLead($teamB)->id);
    }
}
