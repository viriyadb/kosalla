<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\TicketTransferService;
use Tests\Feature\ApiTestCase;

/** Divisi turunan tiket lama: urutan pasti, hanya tim yang di-attach ke org; divisi nonaktif tanpa kandidat. */
class DivisionResolutionTest extends ApiTestCase
{
    use PenugasanFixtures;

    public function test_legacy_handling_teams_are_ordered_and_limited_to_ticket_org(): void
    {
        $org = Organization::factory()->create();
        $first = $this->division($org, 'Divisi A');
        $second = $this->division($org, 'Divisi B');
        $foreign = TeamGroup::factory()->create(['name' => 'Divisi Org Lain', 'is_active' => true]);
        Organization::factory()->create()->teamGroups()->attach($foreign->id);

        $lead = $this->userWithRole('viriyastaff');
        // Urutan pivot sengaja terbalik dari urutan id.
        $foreign->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);
        $second->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);
        $first->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        $legacy = Ticket::factory()->create([
            'organization_id' => $org->id,
            'assigned_to'     => $lead->id,
            'status'          => 'open',
        ]);

        $this->assertSame([$first->id, $second->id], app(TicketTransferService::class)->currentHandlingTeamIds($legacy));
        $this->assertSame($first->id, app(TicketAssignmentService::class)->primaryDivisionId($legacy));
    }

    public function test_legacy_lead_of_team_not_attached_to_org_has_no_division(): void
    {
        $org = Organization::factory()->create();
        $foreign = TeamGroup::factory()->create(['is_active' => true]);
        $lead = $this->member($foreign, 'team-lead');
        $legacy = Ticket::factory()->create([
            'organization_id' => $org->id,
            'assigned_to'     => $lead->id,
            'status'          => 'open',
        ]);

        $this->assertSame([], app(TicketTransferService::class)->currentHandlingTeamIds($legacy));
        $this->assertNull(app(TicketAssignmentService::class)->primaryDivisionId($legacy));
    }

    public function test_inactive_division_has_no_candidates(): void
    {
        $team = $this->division(Organization::factory()->create());
        $this->member($team);
        $team->forceFill(['is_active' => false])->save();

        $picker = app(PicPicker::class);
        $this->assertSame([], $picker->candidates($team->id));
        $this->assertNull($picker->pick($team->id)->user);
    }
}
