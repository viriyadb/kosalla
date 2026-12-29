<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketAssignedNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Ganti PIC oleh Team Lead (SPEC "Ganti PIC (Team Lead)"). */
class ChangePicTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    /** Divisi berisi lead, sari (PIC sekarang), andi; tiket berdivisi dipegang sari. */
    private function scenario(): array
    {
        $org = Organization::factory()->create();
        $team = $this->division($org, 'Divisi Database');
        $lead = $this->member($team, 'team-lead', ['name' => 'Budi Santoso']);
        $sari = $this->member($team, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Pratama']);
        $this->activeTicketFor($andi);
        $this->activeTicketFor($andi);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $team->id,
            'assigned_to'     => $sari->id,
            'status'          => 'open',
        ]);

        return [$ticket, $team, $lead, $sari, $andi];
    }

    private function change(Ticket $t, array $body)
    {
        return $this->patchJson("/api/portal/tickets/{$t->id}/pic", $body);
    }

    public function test_team_lead_changes_pic_and_it_is_recorded(): void
    {
        [$ticket, $team, $lead, $sari, $andi] = $this->scenario();
        Sanctum::actingAs($lead);

        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Cuti', 'note' => 'Sari cuti seminggu'])
            ->assertOk()
            ->assertJsonPath('data.assigned_to', $andi->id)
            ->assertJsonPath('data.assignment.state', 'manual');

        $fresh = $ticket->fresh();
        $this->assertSame($andi->id, (int) $fresh->assigned_to);
        $this->assertNotNull($fresh->assigned_at);
        $this->assertNull($fresh->assignment_waiting_since);

        $ev = TicketEvent::where('ticket_id', $ticket->id)->where('type', 'pic_changed')->firstOrFail();
        $this->assertSame($lead->id, (int) $ev->actor_id);
        $this->assertSame($sari->id, (int) $ev->from_user_id);
        $this->assertSame($andi->id, (int) $ev->to_user_id);
        $this->assertSame($team->id, (int) $ev->to_team_group_id);
        $this->assertSame('Cuti', $ev->reason);
        $this->assertSame('Sari cuti seminggu', $ev->note);

        Notification::assertSentTo($andi, TicketAssignedNotification::class, fn ($n) => $n->audience === 'new');
        Notification::assertSentTo($sari, TicketAssignedNotification::class, fn ($n) => $n->audience === 'old');
        Notification::assertNotSentTo($lead, TicketAssignedNotification::class);
    }

    public function test_non_lead_staff_and_pic_are_forbidden(): void
    {
        [$ticket, , , $sari, $andi] = $this->scenario();

        foreach ([$sari, $andi, $this->userWithRole('viriyastaff')] as $who) {
            Sanctum::actingAs($who);
            $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Beban kerja'])
                ->assertForbidden()
                ->assertJsonPath('message', 'Hanya Team Lead divisi ini yang bisa mengganti PIC.');
        }
        $this->assertSame($sari->id, (int) $ticket->fresh()->assigned_to);
    }

    public function test_superadmin_may_change(): void
    {
        [$ticket, , , , $andi] = $this->scenario();
        $this->actingAsRole('superadmin');

        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Beban kerja'])->assertOk();
    }

    public function test_validation_rules(): void
    {
        [$ticket, , $lead, $sari, $andi] = $this->scenario();
        Sanctum::actingAs($lead);

        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Bosan'])
            ->assertStatus(422)->assertJsonValidationErrors(['reason']);
        $this->change($ticket, ['user_id' => $andi->id])
            ->assertStatus(422)->assertJsonValidationErrors(['reason']);
        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Lainnya'])
            ->assertStatus(422)->assertJsonValidationErrors(['note']);
        $this->change($ticket, ['reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonValidationErrors(['user_id']);

        $outsider = $this->userWithRole('viriyastaff');
        $this->change($ticket, ['user_id' => $outsider->id, 'reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonPath('message', 'PIC baru harus anggota aktif divisi ini.');

        $this->change($ticket, ['user_id' => $sari->id, 'reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonPath('message', 'Orang ini sudah menjadi PIC.');

        $this->assertSame(0, TicketEvent::where('ticket_id', $ticket->id)->count());
    }

    public function test_closed_ticket_cannot_change(): void
    {
        [$ticket, , $lead, , $andi] = $this->scenario();
        $ticket->update(['status' => 'closed']);
        Sanctum::actingAs($lead);

        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonPath('message', 'Tiket sudah ditutup.');
    }

    public function test_waiting_ticket_can_be_assigned_manually(): void
    {
        [$ticket, , $lead, , $andi] = $this->scenario();
        $ticket->update(['assigned_to' => null, 'assignment_waiting_since' => now()]);
        Sanctum::actingAs($lead);

        $this->change($ticket, ['user_id' => $andi->id, 'reason' => 'Lainnya', 'note' => 'Langsung saya tunjuk'])->assertOk();

        $fresh = $ticket->fresh();
        $this->assertSame($andi->id, (int) $fresh->assigned_to);
        $this->assertNull($fresh->assignment_waiting_since);
        $this->assertNull(TicketEvent::where('ticket_id', $ticket->id)->value('from_user_id'));
    }

    public function test_legacy_ticket_without_division_uses_handling_team_lead(): void
    {
        [, $team, $lead, , $andi] = $this->scenario();
        $legacy = Ticket::factory()->create([
            'organization_id' => $team->organizations()->first()->id,
            'assigned_to'     => $lead->id,
            'status'          => 'open',
        ]);
        Sanctum::actingAs($lead);

        $this->change($legacy, ['user_id' => $andi->id, 'reason' => 'Beban kerja'])->assertOk();

        $this->assertSame($team->id, (int) $legacy->fresh()->team_group_id);
    }

    public function test_candidates_endpoint_lists_division_load(): void
    {
        [$ticket, , $lead, $sari, $andi] = $this->scenario();
        Sanctum::actingAs($lead);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertOk();
        $rows = collect($res->json('data'))->keyBy('user_id');
        $this->assertCount(3, $rows);
        $this->assertSame(2, $rows[$andi->id]['active_count']);
        $this->assertTrue($rows[$sari->id]['is_current']);
        $this->assertTrue($rows[$lead->id]['is_lead']);

        Sanctum::actingAs($sari);
        $this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertForbidden();
    }
}
