<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketTransferredNotification;
use App\Services\Assignment\AvailabilityChecker;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Lempar ke divisi lain → PIC otomatis di divisi tujuan (ACC 2026-11-25 (a)). */
class TransferAssignTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    private function scenario(): array
    {
        $org = Organization::factory()->create();
        $from = $this->division($org, 'Divisi Database');
        $fromLead = $this->member($from, 'team-lead');
        $sari = $this->member($from, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $to = $this->division($org, 'Divisi Infrastruktur');
        $toLead = $this->member($to, 'team-lead');
        $lina = $this->member($to, 'engineer-staff', ['name' => 'Lina Marlina']);
        $this->activeTicketFor($toLead);
        $this->activeTicketFor($toLead);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $from->id,
            'assigned_to'     => $sari->id,
            'status'          => 'open',
        ]);

        return [$ticket, $from, $fromLead, $sari, $to, $toLead, $lina];
    }

    private function transfer(Ticket $t, int $toId)
    {
        return $this->patchJson("/api/portal/tickets/{$t->id}/transfer", [
            'to_team_group_id' => $toId,
            'note'             => 'Masalah ada di jaringan',
        ]);
    }

    public function test_transfer_moves_division_and_picks_pic_there(): void
    {
        [$ticket, $from, $fromLead, $sari, $to, $toLead, $lina] = $this->scenario();
        Sanctum::actingAs($fromLead);

        $this->transfer($ticket, $to->id)
            ->assertOk()
            ->assertJsonPath('data.assigned_to', $lina->id);

        $fresh = $ticket->fresh();
        $this->assertSame($to->id, (int) $fresh->team_group_id);
        $this->assertSame($lina->id, (int) $fresh->assigned_to);

        $events = $ticket->events()->get();
        $this->assertSame(['transferred', 'pic_auto'], $events->pluck('type')->all());
        $this->assertSame($fromLead->id, (int) $events[0]->actor_id);
        $this->assertSame($from->id, (int) $events[0]->from_team_group_id);
        $this->assertSame($to->id, (int) $events[0]->to_team_group_id);
        $this->assertSame($sari->id, (int) $events[0]->from_user_id);
        $this->assertSame('Masalah ada di jaringan', $events[0]->note);
        $this->assertSame('transfer', $events[1]->meta['source']);
        $this->assertSame($to->id, (int) $events[1]->to_team_group_id);

        Notification::assertSentTo($lina, TicketTransferredNotification::class);
        Notification::assertNotSentTo($toLead, TicketTransferredNotification::class);

        // Divisi asal tidak lagi memegang tiket → lead lama tidak bisa melempar lagi.
        $this->transfer($ticket, $from->id)->assertForbidden();
    }

    public function test_transfer_waits_when_nobody_in_target_is_available(): void
    {
        [$ticket, , $fromLead, , $to, $toLead, $lina] = $this->scenario();
        app()->instance(AvailabilityChecker::class, new class implements AvailabilityChecker {
            public function unavailable(array $userIds, CarbonInterface $at): array
            {
                return array_fill_keys($userIds, 'Cuti');
            }
        });
        Sanctum::actingAs($fromLead);

        $this->transfer($ticket, $to->id)->assertOk()->assertJsonPath('data.assigned_to', null);

        $fresh = $ticket->fresh();
        $this->assertSame($to->id, (int) $fresh->team_group_id);
        $this->assertNotNull($fresh->assignment_waiting_since);
        $this->assertSame(['transferred', 'pic_waiting'], $ticket->events()->pluck('type')->all());
        Notification::assertSentTo($toLead, TicketTransferredNotification::class);
        Notification::assertNotSentTo($lina, TicketTransferredNotification::class);
    }
}
