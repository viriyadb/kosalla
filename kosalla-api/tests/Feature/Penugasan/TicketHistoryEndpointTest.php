<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** GET /portal/tickets/{id}/history + data penugasan di GET /portal/tickets/{id}. */
class TicketHistoryEndpointTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    /** Tiket dibuat customer lewat portal → riwayat created/distributed/pic_auto. */
    private function scenario(): array
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org, 'Divisi Database');
        $lead = $this->member($team, 'team-lead', ['name' => 'Budi Santoso']);
        $sari = $this->member($team, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $this->activeTicketFor($lead);
        $item = $this->productFor($org, $team);
        $cust = $this->customer($org, $location);
        Sanctum::actingAs($cust);
        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($item))->assertCreated()->json('data.id');

        return [Ticket::findOrFail($id), $org, $team, $lead, $sari, $cust];
    }

    public function test_staff_gets_full_history(): void
    {
        [$ticket, , , $lead] = $this->scenario();
        Sanctum::actingAs($lead);

        $this->getJson("/api/portal/tickets/{$ticket->id}/history")
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.1.title', 'Masuk Divisi Database')
            ->assertJsonPath('data.2.title', 'PIC otomatis: Sari Wulandari')
            ->assertJsonPath('data.2.detail', 'Satu-satunya anggota yang tersedia selain Team Lead (Team Lead hanya cadangan).');
    }

    public function test_customer_gets_filtered_history(): void
    {
        [$ticket, , , , , $cust] = $this->scenario();
        Sanctum::actingAs($cust);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}/history")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.1.title', 'Tiket ditangani Sari Wulandari')
            ->assertJsonPath('data.1.detail', null);

        $this->assertStringNotContainsString('Divisi', $res->getContent());
    }

    public function test_customer_only_sees_the_last_pic_name(): void
    {
        // Revisi B13: pergantian PIC adalah info internal; customer hanya tahu siapa yang sekarang.
        [$ticket, , $team, $lead, $sari, $cust] = $this->scenario();
        $andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Engineer']);
        $dina = $this->member($team, 'engineer-staff', ['name' => 'Dina DBA']);
        foreach ([[$sari, $andi], [$andi, $dina]] as [$from, $to]) {
            \App\Models\TicketEvent::record($ticket, \App\Models\TicketEvent::PIC_CHANGED, [
                'actor_id' => $lead->id, 'from_user_id' => $from->id, 'to_user_id' => $to->id, 'reason' => 'Cuti',
            ]);
        }

        Sanctum::actingAs($cust);
        $res = $this->getJson("/api/portal/tickets/{$ticket->id}/history")->assertOk();
        $pic = collect($res->json('data'))->whereIn('type', ['pic_auto', 'pic_changed'])->pluck('title')->values()->all();
        $this->assertSame(['Ditangani tim Viriya', 'Ditangani tim Viriya', 'Tiket kini ditangani Dina DBA'], $pic);
        $this->assertStringNotContainsString('Sari', $res->getContent());
        $this->assertStringNotContainsString('Andi', $res->getContent());

        Sanctum::actingAs($lead);
        $staff = $this->getJson("/api/portal/tickets/{$ticket->id}/history")->assertOk()->getContent();
        $this->assertStringContainsString('Sari Wulandari', $staff);
        $this->assertStringContainsString('Andi Engineer', $staff);
    }

    public function test_customer_of_other_org_is_forbidden(): void
    {
        [$ticket] = $this->scenario();
        $stranger = $this->userWithRole('custstaff', ['organization_id' => Organization::factory()->create()->id]);
        Sanctum::actingAs($stranger);

        $this->getJson("/api/portal/tickets/{$ticket->id}/history")->assertForbidden();
    }

    public function test_show_exposes_assignment_and_permissions_to_staff(): void
    {
        [$ticket, , $team, $lead, $sari] = $this->scenario();

        Sanctum::actingAs($lead);
        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.team_group.id', $team->id)
            ->assertJsonPath('data.team_group.name', 'Divisi Database')
            ->assertJsonPath('data.assignment.state', 'auto')
            ->assertJsonPath('data.assignment.pic.name', 'Sari Wulandari')
            ->assertJsonPath('data.assignment.team.name', 'Divisi Database')
            ->assertJsonPath('data.assignment.reason', 'Satu-satunya anggota yang tersedia selain Team Lead (Team Lead hanya cadangan).')
            ->assertJsonPath('data.assignment.by', null)
            ->assertJsonCount(2, 'data.assignment.candidates')
            ->assertJsonPath('data.can_change_pic', true)
            ->assertJsonPath('data.can_close', true);

        Sanctum::actingAs($sari);
        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.can_change_pic', false)
            ->assertJsonPath('data.can_close', true);
    }

    public function test_show_hides_assignment_from_customer(): void
    {
        [$ticket, , , , , $cust] = $this->scenario();
        Sanctum::actingAs($cust);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.assignment', null)
            ->assertJsonPath('data.team_group', null)
            ->assertJsonPath('data.can_change_pic', false)
            ->assertJsonPath('data.can_close', false)
            ->assertJsonPath('data.assignee.name', 'Sari Wulandari');

        $this->assertStringNotContainsString('candidates', $res->getContent());
        foreach (['team_group_id', 'assigned_at', 'assignment_waiting_since'] as $key) {
            $this->assertArrayNotHasKey($key, $res->json('data'), $key);
        }

        // Daftar tiket customer juga tanpa kolom penugasan internal.
        $row = $this->getJson('/api/portal/tickets')->assertOk()->json('data.0');
        $this->assertSame($ticket->id, $row['id']);
        foreach (['team_group_id', 'assigned_at', 'assignment_waiting_since'] as $key) {
            $this->assertArrayNotHasKey($key, $row, "list: {$key}");
        }
    }

    public function test_manual_and_legacy_assignment_states(): void
    {
        [$ticket, , , $lead, $sari] = $this->scenario();
        TicketEvent::record($ticket, TicketEvent::PIC_CHANGED, [
            'actor_id' => $lead->id, 'from_user_id' => $sari->id, 'to_user_id' => $lead->id,
            'reason' => 'Cuti', 'note' => 'Sari cuti seminggu',
        ]);
        $ticket->update(['assigned_to' => $lead->id]);
        Sanctum::actingAs($lead);

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertJsonPath('data.assignment.state', 'manual')
            ->assertJsonPath('data.assignment.reason', 'Cuti · Sari cuti seminggu')
            ->assertJsonPath('data.assignment.by.name', 'Budi Santoso')
            ->assertJsonPath('data.assignment.candidates', null);

        $legacy = Ticket::factory()->create(['organization_id' => $ticket->organization_id, 'assigned_to' => $lead->id]);
        $this->getJson("/api/portal/tickets/{$legacy->id}")
            ->assertJsonPath('data.assignment.state', 'none')
            ->assertJsonPath('data.assignment.pic.name', 'Budi Santoso');
    }
}
