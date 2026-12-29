<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\ApiTestCase;

/** Tutup tiket hanya PIC / Team Lead divisi / superadmin + riwayat tutup & buka kembali. */
class CloseTicketTest extends ApiTestCase
{
    use PenugasanFixtures;

    private const FORBIDDEN = 'Hanya PIC atau Team Lead divisi ini yang bisa menutup tiket.';

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    private function scenario(): array
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $pic = $this->member($team);
        $colleague = $this->member($team);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $team->id,
            'assigned_to'     => $pic->id,
            'status'          => 'open',
        ]);

        return [$ticket, $team, $lead, $pic, $colleague];
    }

    private function closedEvent(Ticket $t): ?TicketEvent
    {
        return TicketEvent::where('ticket_id', $t->id)->where('type', 'closed')->first();
    }

    public function test_pic_can_close_and_it_is_recorded(): void
    {
        [$ticket, , , $pic] = $this->scenario();
        Sanctum::actingAs($pic);

        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();

        $this->assertSame('closed', $ticket->fresh()->status);
        $ev = $this->closedEvent($ticket);
        $this->assertSame($pic->id, (int) $ev->actor_id);
        $this->assertSame('pic', $ev->meta['as']);
    }

    public function test_division_lead_and_superadmin_can_close(): void
    {
        [$ticket, , $lead] = $this->scenario();
        Sanctum::actingAs($lead);
        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();
        $this->assertSame('lead', $this->closedEvent($ticket)->meta['as']);

        [$other] = $this->scenario();
        $this->actingAsRole('superadmin');
        $this->patchJson("/api/tickets/{$other->id}/close")->assertOk();
        $this->assertSame('superadmin', $this->closedEvent($other)->meta['as']);
    }

    public function test_other_staff_cannot_close(): void
    {
        [$ticket, , , , $colleague] = $this->scenario();

        foreach ([$colleague, $this->userWithRole('viriyastaff')] as $who) {
            Sanctum::actingAs($who);
            $this->patchJson("/api/tickets/{$ticket->id}/close")
                ->assertForbidden()
                ->assertJsonPath('message', self::FORBIDDEN);
        }

        $this->assertSame('open', $ticket->fresh()->status);
        $this->assertNull($this->closedEvent($ticket));
    }

    public function test_already_closed_is_idempotent_without_new_event(): void
    {
        [$ticket, , , $pic] = $this->scenario();
        Sanctum::actingAs($pic);
        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();
        $this->patchJson("/api/tickets/{$ticket->id}/close")
            ->assertOk()
            ->assertJsonPath('message', 'Tiket ini sudah ditutup.');

        $this->assertSame(1, TicketEvent::where('ticket_id', $ticket->id)->where('type', 'closed')->count());
    }

    public function test_legacy_ticket_lead_of_handling_team_can_close(): void
    {
        [, $team, $lead] = $this->scenario();
        $legacy = Ticket::factory()->create([
            'organization_id' => $team->organizations()->first()->id,
            'assigned_to'     => $lead->id,
            'status'          => 'open',
        ]);
        $engineer = $this->member($team);

        Sanctum::actingAs($engineer);
        $this->patchJson("/api/tickets/{$legacy->id}/close")->assertForbidden();

        Sanctum::actingAs($lead);
        $this->patchJson("/api/tickets/{$legacy->id}/close")->assertOk();
    }

    private function spatieStaff($user): void
    {
        Role::findOrCreate('engineer-staff', 'web');
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $user->assignRole('engineer-staff');
    }

    public function test_status_endpoint_uses_same_close_rule_and_records_reopen(): void
    {
        [$ticket, $team, $lead, $pic, $colleague] = $this->scenario();
        $this->spatieStaff($colleague);
        $this->spatieStaff($pic);

        Sanctum::actingAs($colleague);
        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'closed'])
            ->assertForbidden()
            ->assertJsonPath('message', self::FORBIDDEN);

        Sanctum::actingAs($pic);
        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'closed'])->assertOk();
        $this->patchJson("/api/tickets/{$ticket->id}/status", [
            'status'      => 'open',
            'assigned_to' => $colleague->id, // diabaikan: penugasan hanya lewat Ganti PIC/Lempar
        ])->assertOk();

        $fresh = $ticket->fresh();
        $this->assertSame('open', $fresh->status);
        $this->assertSame($pic->id, (int) $fresh->assigned_to);
        $this->assertSame(['closed', 'reopened'], $ticket->events()->pluck('type')->all());
        $this->assertSame($pic->id, (int) $ticket->events()->get()[1]->actor_id);
    }
}
