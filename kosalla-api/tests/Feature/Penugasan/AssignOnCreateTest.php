<?php

namespace Tests\Feature\Penugasan;

use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketCreatedNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** PIC otomatis + email saat tiket dibuat (SPEC "Tiket baru" & "Email tiket baru"). */
class AssignOnCreateTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    private function create(array $payload): Ticket
    {
        $id = $this->postJson('/api/portal/tickets', $payload)->assertCreated()->json('data.id');

        return Ticket::findOrFail($id);
    }

    private function types(Ticket $t): array
    {
        return $t->events()->pluck('type')->all();
    }

    public function test_portal_store_picks_pic_in_product_division_and_ignores_payload_handler(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $sari = $this->member($team, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $this->activeTicketFor($lead);
        $item = $this->productFor($org, $team);
        $cust = $this->customer($org, $location);
        Sanctum::actingAs($cust);

        $ticket = $this->create($this->ticketPayload($item, ['assigned_to' => $lead->id]));

        $this->assertSame($team->id, (int) $ticket->team_group_id);
        $this->assertSame($sari->id, (int) $ticket->assigned_to);
        $this->assertNotNull($ticket->assigned_at);
        $this->assertNull($ticket->assignment_waiting_since);
        $this->assertSame(['created', 'distributed', 'pic_auto'], $this->types($ticket));

        $events = $ticket->events()->get();
        $this->assertSame($cust->id, (int) $events[0]->actor_id);
        $this->assertSame('Produk PostgreSQL Enterprise · prioritas high', $events[0]->note);
        $this->assertSame($team->id, (int) $events[1]->to_team_group_id);
        $this->assertSame('Dari produk PostgreSQL Enterprise', $events[1]->note);
        $this->assertNull($events[2]->actor_id);
        $this->assertSame($sari->id, (int) $events[2]->to_user_id);
        $this->assertSame('create', $events[2]->meta['source']);
        $this->assertCount(2, $events[2]->meta['candidates']);
        $this->assertSame('Satu-satunya anggota yang tersedia selain Team Lead (Team Lead hanya cadangan).', $events[2]->note);
    }

    public function test_division_without_members_waits(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $item = $this->productFor($org, $team);
        Sanctum::actingAs($this->customer($org, $location));

        $ticket = $this->create($this->ticketPayload($item));

        $this->assertSame($team->id, (int) $ticket->team_group_id);
        $this->assertNull($ticket->assigned_to);
        $this->assertNotNull($ticket->assignment_waiting_since);
        $this->assertSame(['created', 'distributed', 'pic_waiting'], $this->types($ticket));
    }

    public function test_product_without_division_only_records_created(): void
    {
        [$org, $location] = $this->orgWithContract();
        $item = $this->productFor($org, null);
        Sanctum::actingAs($this->customer($org, $location));

        $ticket = $this->create($this->ticketPayload($item));

        $this->assertNull($ticket->team_group_id);
        $this->assertNull($ticket->assigned_to);
        $this->assertNull($ticket->assignment_waiting_since);
        $this->assertSame(['created'], $this->types($ticket));
    }

    public function test_new_ticket_email_goes_to_pic_only_on_staff_side(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $pic = $this->member($team);
        $this->activeTicketFor($lead);
        $otherTeam = $this->division($org, 'Divisi Lain');
        $otherMember = $this->member($otherTeam);
        $item = $this->productFor($org, $team);
        $cust = $this->customer($org, $location);
        $colleague = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        Sanctum::actingAs($cust);

        $this->create($this->ticketPayload($item));

        Notification::assertSentTo($pic, TicketCreatedNotification::class);
        Notification::assertSentTo($cust, TicketCreatedNotification::class);
        Notification::assertSentTo($colleague, TicketCreatedNotification::class);
        Notification::assertNotSentTo($lead, TicketCreatedNotification::class);
        Notification::assertNotSentTo($otherMember, TicketCreatedNotification::class);
    }

    public function test_waiting_ticket_email_goes_to_division_leads(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $engineer = $this->member($team);
        $item = $this->productFor($org, $team);
        Sanctum::actingAs($this->customer($org, $location));
        // Semua anggota tidak tersedia → tiket menunggu.
        app()->instance(\App\Services\Assignment\AvailabilityChecker::class, new class implements \App\Services\Assignment\AvailabilityChecker {
            public function unavailable(array $userIds, \Carbon\CarbonInterface $at): array
            {
                return array_fill_keys($userIds, 'Cuti');
            }
        });

        $ticket = $this->create($this->ticketPayload($item));

        $this->assertNull($ticket->assigned_to);
        Notification::assertSentTo($lead, TicketCreatedNotification::class);
        Notification::assertNotSentTo($engineer, TicketCreatedNotification::class);
    }

    public function test_waiting_ticket_in_division_without_lead_falls_back_to_team_broadcast(): void
    {
        [$org, $location] = $this->orgWithContract();
        $empty = $this->division($org, 'Divisi Kosong'); // tanpa anggota → menunggu, tanpa Team Lead
        $otherTeam = $this->division($org, 'Divisi Lain');
        $otherMember = $this->member($otherTeam);
        $item = $this->productFor($org, $empty);
        Sanctum::actingAs($this->customer($org, $location));

        $ticket = $this->create($this->ticketPayload($item));

        $this->assertNull($ticket->assigned_to);
        $this->assertSame($empty->id, (int) $ticket->team_group_id);
        Notification::assertSentTo($otherMember, TicketCreatedNotification::class);
    }

    public function test_ticket_without_division_keeps_old_team_broadcast(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $engineer = $this->member($team);
        $item = $this->productFor($org, null);
        Sanctum::actingAs($this->customer($org, $location));

        $this->create($this->ticketPayload($item));

        Notification::assertSentTo($engineer, TicketCreatedNotification::class);
    }

    public function test_admin_store_also_records_and_picks(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $pic = $this->member($team);
        $item = $this->productFor($org, $team);
        $admin = $this->actingAsRole('superadmin', ['organization_id' => $org->id, 'location_id' => $location->id]);

        $id = $this->postJson('/api/admin/tickets', $this->ticketPayload($item))->assertCreated()->json('id');
        $ticket = Ticket::findOrFail($id);

        $this->assertSame($pic->id, (int) $ticket->assigned_to);
        $this->assertSame(['created', 'distributed', 'pic_auto'], $this->types($ticket));
        $this->assertSame($admin->id, (int) $ticket->events()->first()->actor_id);
        Notification::assertSentTo($pic, TicketCreatedNotification::class);
    }
}
