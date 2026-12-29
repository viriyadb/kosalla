<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketEvent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Tiket tanpa divisi dan tanpa PIC (team_group_id & assigned_to null) —
 * keputusan user 2026-12-07: Team Lead tim AKTIF mana pun yang di-attach ke
 * organisasi tiket boleh menutup dan memilih PIC; memilih PIC mengisi
 * team_group_id dengan tim Team Lead itu (tim tempat PIC berada).
 */
class UndistributedTicketTest extends ApiTestCase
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
        $team = $this->division($org, 'Divisi Database');
        $lead = $this->member($team, 'team-lead', ['name' => 'Budi Santoso']);
        $staff = $this->member($team, 'engineer-staff', ['name' => 'Andi Pratama']);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => null,
            'assigned_to'     => null,
            'status'          => 'open',
        ]);

        return [$ticket, $team, $lead, $staff, $org];
    }

    private function change(Ticket $t, array $body)
    {
        return $this->patchJson("/api/portal/tickets/{$t->id}/pic", $body);
    }

    public function test_lead_of_attached_team_sees_flags_and_candidates(): void
    {
        [$ticket, , $lead, $staff] = $this->scenario();
        Sanctum::actingAs($lead);

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.can_close', true)
            ->assertJsonPath('data.can_change_pic', true);

        $ids = collect($this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertOk()->json('data'))
            ->pluck('user_id')->sort()->values()->all();
        $this->assertSame(collect([$lead->id, $staff->id])->sort()->values()->all(), $ids);
    }

    public function test_lead_of_attached_team_chooses_pic_and_ticket_joins_that_division(): void
    {
        [$ticket, $team, $lead, $staff] = $this->scenario();
        Sanctum::actingAs($lead);

        // Alasan tetap wajib.
        $this->change($ticket, ['user_id' => $staff->id])->assertStatus(422);

        $this->change($ticket, ['user_id' => $staff->id, 'reason' => 'Beban kerja'])
            ->assertOk()
            ->assertJsonPath('data.assigned_to', $staff->id)
            ->assertJsonPath('data.assignment.state', 'manual')
            ->assertJsonPath('data.assignment.team.id', $team->id);

        $fresh = $ticket->fresh();
        $this->assertSame($team->id, (int) $fresh->team_group_id);
        $this->assertSame($staff->id, (int) $fresh->assigned_to);
        $this->assertNotNull($fresh->assigned_at);

        $events = $ticket->events()->get();
        $this->assertSame(['distributed', 'pic_changed'], $events->pluck('type')->all());
        $this->assertSame($lead->id, (int) $events[0]->actor_id);
        $this->assertSame($team->id, (int) $events[0]->to_team_group_id);
        $this->assertSame($lead->id, (int) $events[1]->actor_id);
        $this->assertNull($events[1]->from_user_id);
        $this->assertSame('Beban kerja', $events[1]->reason);
        $this->assertSame($team->id, (int) $events[1]->to_team_group_id);
    }

    public function test_lead_of_attached_team_can_close(): void
    {
        [$ticket, , $lead] = $this->scenario();
        Sanctum::actingAs($lead);

        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();

        $this->assertSame('closed', $ticket->fresh()->status);
        $ev = TicketEvent::where('ticket_id', $ticket->id)->where('type', 'closed')->firstOrFail();
        $this->assertSame('lead', $ev->meta['as']);
    }

    public function test_plain_staff_of_attached_team_cannot_close_or_choose_pic(): void
    {
        [$ticket, , , $staff] = $this->scenario();
        Sanctum::actingAs($staff);

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.can_close', false)
            ->assertJsonPath('data.can_change_pic', false);
        $this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertForbidden();
        $this->change($ticket, ['user_id' => $staff->id, 'reason' => 'Beban kerja'])->assertForbidden();
        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertForbidden();

        $this->assertSame('open', $ticket->fresh()->status);
        $this->assertNull($ticket->fresh()->assigned_to);
    }

    public function test_lead_of_team_not_attached_or_inactive_cannot_close_or_choose_pic(): void
    {
        [$ticket, $team, , $staff, $org] = $this->scenario();

        // Team Lead tim yang di-attach ke org LAIN (tetap bisa melihat tiket
        // sebagai anggota biasa divisi yang di-attach).
        $foreign = TeamGroup::factory()->create(['name' => 'Divisi Org Lain', 'is_active' => true]);
        Organization::factory()->create()->teamGroups()->attach($foreign->id);
        $foreignLead = $this->member($foreign, 'team-lead');
        $team->users()->attach($foreignLead->id, ['role' => 'engineer-staff', 'is_active' => true]);

        // Team Lead tim yang di-attach ke org tiket tapi timnya nonaktif.
        $inactive = $this->division($org, 'Divisi Lama');
        $inactiveLead = $this->member($inactive, 'team-lead');
        $inactive->forceFill(['is_active' => false])->save();
        $team->users()->attach($inactiveLead->id, ['role' => 'engineer-staff', 'is_active' => true]);

        foreach (['org lain' => $foreignLead, 'nonaktif' => $inactiveLead] as $label => $who) {
            Sanctum::actingAs($who);
            $this->getJson("/api/portal/tickets/{$ticket->id}")
                ->assertOk()
                ->assertJsonPath('data.can_close', false)
                ->assertJsonPath('data.can_change_pic', false);
            $this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertForbidden();
            $this->change($ticket, ['user_id' => $staff->id, 'reason' => 'Beban kerja'])->assertForbidden();
            $this->patchJson("/api/tickets/{$ticket->id}/close")->assertForbidden();
        }

        $this->assertSame('open', $ticket->fresh()->status);
        $this->assertSame(0, $ticket->events()->count());
    }

    public function test_lead_of_several_attached_teams_uses_the_team_of_chosen_pic(): void
    {
        [$ticket, $first, $lead, $staffFirst, $org] = $this->scenario();
        $second = $this->division($org, 'Divisi Infrastruktur');
        $second->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);
        $staffSecond = $this->member($second, 'engineer-staff', ['name' => 'Lina Marlina']);
        $both = $this->member($second, 'engineer-staff', ['name' => 'Rudi Hartono']);
        $first->users()->attach($both->id, ['role' => 'engineer-staff', 'is_active' => true]);
        Sanctum::actingAs($lead);

        $ids = collect($this->getJson("/api/portal/tickets/{$ticket->id}/pic-candidates")->assertOk()->json('data'))
            ->pluck('user_id');
        $this->assertCount(4, $ids);
        $this->assertSame($ids->unique()->count(), $ids->count());
        $this->assertTrue($ids->contains($staffFirst->id) && $ids->contains($staffSecond->id) && $ids->contains($both->id));

        $this->change($ticket, ['user_id' => $staffSecond->id, 'reason' => 'Butuh keahlian khusus'])->assertOk();
        $this->assertSame($second->id, (int) $ticket->fresh()->team_group_id);

        // PIC anggota kedua tim → tim dengan id terkecil.
        [$other] = $this->scenario();
        $otherOrg = Organization::find($other->organization_id);
        $otherOrg->teamGroups()->attach([$first->id, $second->id]);
        $this->change($other, ['user_id' => $both->id, 'reason' => 'Beban kerja'])->assertOk();
        $this->assertSame(min($first->id, $second->id), (int) $other->fresh()->team_group_id);
    }

    public function test_superadmin_rules_unchanged(): void
    {
        [$ticket] = $this->scenario();
        $this->actingAsRole('superadmin');

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.can_close', true)
            ->assertJsonPath('data.can_change_pic', false);
    }
}
