<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\TicketComment;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Tiket Saya (fitur 13): tiket aktif yang dipegang, urut prioritas lalu lama menunggu. */
class MyTicketsTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-01 03:00:00', 'UTC'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function comment($ticket, $user, string $at, bool $internal = false): void
    {
        $c = TicketComment::create(['ticket_id' => $ticket->id, 'user_id' => $user->id, 'body' => '<p>x</p>', 'is_internal' => $internal]);
        $c->forceFill(['created_at' => Carbon::parse($at, 'UTC')])->save();
    }

    public function test_only_my_active_tickets_sorted_by_priority_then_longest_waiting(): void
    {
        $org = Organization::factory()->create(['name' => 'PT Sinar Logistik']);
        $andi = $this->userWithRole('viriyastaff');
        $other = $this->userWithRole('viriyastaff');
        $at = fn (string $d) => Carbon::parse($d, 'UTC');

        $normalOld = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'priority' => 'normal', 'created_at' => $at('2026-11-20 02:00')]);
        $high = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'priority' => 'high', 'created_at' => $at('2026-11-30 02:00')]);
        $normalNew = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'priority' => 'normal', 'created_at' => $at('2026-11-29 02:00')]);
        $this->activeTicketFor($andi, ['status' => 'closed']);
        $this->activeTicketFor($other);
        Sanctum::actingAs($andi);

        $rows = $this->getJson('/api/portal/my-tickets')->assertOk()->json('data');

        $this->assertSame([$high->id, $normalOld->id, $normalNew->id], array_column($rows, 'id'));
        $this->assertSame('PT Sinar Logistik', $rows[0]['organization']);
        $this->assertSame('high', $rows[0]['priority']);
        $this->assertSame($high->ticket_number, $rows[0]['ticket_number']);
    }

    public function test_waiting_since_and_last_sender_ignore_internal_notes(): void
    {
        [$org, $location] = $this->orgWithContract();
        $andi = $this->userWithRole('viriyastaff');
        $cust = $this->customer($org, $location);

        $fromCust = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'created_at' => Carbon::parse('2026-11-25 02:00', 'UTC')]);
        $this->comment($fromCust, $andi, '2026-11-26 02:00');
        $this->comment($fromCust, $cust, '2026-11-27 02:00');
        $this->comment($fromCust, $andi, '2026-11-28 02:00', true); // catatan internal: diabaikan

        $noReply = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'created_at' => Carbon::parse('2026-11-24 02:00', 'UTC')]);
        $fromViriya = $this->activeTicketFor($andi, ['organization_id' => $org->id, 'created_at' => Carbon::parse('2026-11-23 02:00', 'UTC')]);
        $this->comment($fromViriya, $andi, '2026-11-30 02:00');
        Sanctum::actingAs($andi);

        $rows = collect($this->getJson('/api/portal/my-tickets')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame('customer', $rows[$fromCust->id]['last_public_from']);
        $this->assertSame('2026-11-27T02:00:00.000000Z', $rows[$fromCust->id]['waiting_since']);
        $this->assertNull($rows[$noReply->id]['last_public_from']);
        $this->assertSame('2026-11-24T02:00:00.000000Z', $rows[$noReply->id]['waiting_since']);
        $this->assertSame('viriya', $rows[$fromViriya->id]['last_public_from']);
        $this->assertSame('2026-11-30T02:00:00.000000Z', $rows[$fromViriya->id]['waiting_since']);
    }

    public function test_customer_is_refused(): void
    {
        $this->actingAsRole('custstaff');
        $this->getJson('/api/portal/my-tickets')->assertForbidden();
    }
}
