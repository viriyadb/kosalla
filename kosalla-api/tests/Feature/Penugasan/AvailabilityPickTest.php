<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\UserUnavailability;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** PIC otomatis melewati anggota yang ditandai tidak tersedia (fitur 10). */
class AvailabilityPickTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    public function test_new_ticket_skips_member_on_leave_even_with_lighter_load(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $dimas = $this->member($team);
        $this->activeTicketFor($lead);
        UserUnavailability::create(['user_id' => $dimas->id, 'until_date' => now('Asia/Jakarta')->addDays(3)->toDateString(), 'reason' => 'Cuti']);
        $item = $this->productFor($org, $team);
        Sanctum::actingAs($this->customer($org, $location));

        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($item))->assertCreated()->json('data.id');

        $this->assertSame($lead->id, (int) Ticket::findOrFail($id)->assigned_to);
    }

    public function test_sweep_waits_while_the_only_member_is_away_and_assigns_after_the_date(): void
    {
        $team = $this->division(Organization::factory()->create());
        $sari = $this->member($team);
        $away = UserUnavailability::create(['user_id' => $sari->id, 'until_date' => now('Asia/Jakarta')->toDateString(), 'reason' => 'Sakit']);
        $ticket = Ticket::factory()->create([
            'organization_id'          => Organization::factory()->create()->id,
            'team_group_id'            => $team->id,
            'assigned_to'              => null,
            'status'                   => 'open',
            'assignment_waiting_since' => now()->subHour(),
        ]);

        $this->artisan('tickets:assign-waiting')->assertSuccessful();
        $this->assertNull($ticket->fresh()->assigned_to);

        $away->update(['ended_at' => now()]);
        $this->artisan('tickets:assign-waiting')->assertSuccessful();
        $this->assertSame($sari->id, (int) $ticket->fresh()->assigned_to);
    }
}
