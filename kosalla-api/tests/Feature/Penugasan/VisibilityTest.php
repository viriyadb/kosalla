<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Viriyastaff tanpa tim tidak melihat tiket (ACC 2026-11-25 (b)). */
class VisibilityTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_staff_without_team_sees_no_tickets_and_cannot_open_any(): void
    {
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $org->id]);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')->assertOk()->assertJsonPath('total', 0)->assertJsonCount(0, 'data');
        $this->getJson("/api/portal/tickets?org_id={$org->id}")->assertOk()->assertJsonPath('total', 0);
        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertForbidden();
        $this->getJson("/api/portal/tickets/{$ticket->id}/history")->assertForbidden();
    }

    public function test_inactive_membership_counts_as_no_team(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $staff = $this->member($team, 'engineer-staff', ['organization_id' => $org->id], false);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')->assertOk()->assertJsonPath('total', 0);
        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertForbidden();
    }

    public function test_staff_with_team_still_scoped_to_attached_organisations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $team = $this->division($orgA);
        $staff = $this->member($team, 'engineer-staff', ['organization_id' => $orgA->id]);
        $mine = Ticket::factory()->create(['organization_id' => $orgA->id, 'ticket_number' => 'TCK-A-1']);
        $other = Ticket::factory()->create(['organization_id' => $orgB->id, 'ticket_number' => 'TCK-B-1']);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.ticket_number', 'TCK-A-1');
        $this->getJson("/api/portal/tickets/{$mine->id}")->assertOk();
        $this->getJson("/api/portal/tickets/{$other->id}")->assertForbidden();
    }

    public function test_superadmin_still_sees_everything(): void
    {
        $ticket = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $this->actingAsRole('superadmin');

        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();
    }
}
