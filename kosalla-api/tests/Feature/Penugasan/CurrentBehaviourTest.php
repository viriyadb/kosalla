<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Notifications\TicketCreatedNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Karakterisasi perilaku penugasan SEBELUM paket penugasan tahap 1
 * (origin/main 54da985). Tiap test di sini menggambarkan perilaku lama;
 * saat perilaku itu sengaja diubah, test-nya dipindah ke test perilaku baru.
 */
class CurrentBehaviourTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    public function test_store_keeps_payload_handler_and_leaves_division_empty(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $item = $this->productFor($org, $team);
        Sanctum::actingAs($this->customer($org, $location));

        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($item, ['assigned_to' => $lead->id]))
            ->assertCreated()
            ->json('data.id');

        $ticket = Ticket::find($id);
        $this->assertSame($lead->id, (int) $ticket->assigned_to);
        $this->assertNull($ticket->team_group_id);
    }

    public function test_new_ticket_email_goes_to_every_member_of_attached_teams(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $engineer = $this->member($team);
        $item = $this->productFor($org, $team);
        Sanctum::actingAs($this->customer($org, $location));

        $this->postJson('/api/portal/tickets', $this->ticketPayload($item, ['assigned_to' => $lead->id]))
            ->assertCreated();

        Notification::assertSentTo($engineer, TicketCreatedNotification::class);
        Notification::assertSentTo($lead, TicketCreatedNotification::class);
    }

    public function test_transfer_overwrites_handler_with_target_lead_without_db_trace(): void
    {
        $org = Organization::factory()->create();
        $from = $this->division($org, 'Divisi Database');
        $fromLead = $this->member($from, 'team-lead');
        $to = $this->division($org, 'Divisi Infrastruktur');
        $toLead = $this->member($to, 'team-lead');
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'assigned_to' => $fromLead->id]);

        Sanctum::actingAs($fromLead);
        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [
            'to_team_group_id' => $to->id,
            'note'             => 'Salah divisi',
        ])->assertOk();

        $fresh = $ticket->fresh();
        $this->assertSame($toLead->id, (int) $fresh->assigned_to);
        $this->assertNull($fresh->team_group_id);
    }

    public function test_any_viriyastaff_can_close_any_ticket(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $pic = $this->member($team);
        $stranger = $this->userWithRole('viriyastaff');
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'assigned_to' => $pic->id]);

        Sanctum::actingAs($stranger);
        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();

        $this->assertSame('closed', $ticket->fresh()->status);
    }

    public function test_viriyastaff_without_team_sees_all_organisations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $ticketA = Ticket::factory()->create(['organization_id' => $orgA->id]);
        Ticket::factory()->create(['organization_id' => $orgB->id]);

        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $orgA->id]);
        Sanctum::actingAs($staff);

        $total = $this->getJson('/api/portal/tickets')->assertOk()->json('total');
        $this->assertGreaterThanOrEqual(2, $total);
        $this->getJson("/api/portal/tickets/{$ticketA->id}")->assertOk();
    }
}
