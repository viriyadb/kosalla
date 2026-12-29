<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\UserUnavailability;
use App\Notifications\TicketAssignedNotification;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Alihkan tiket aktif anggota (fitur 10): rencana, perkiraan, dan eksekusi. */
class ReassignTest extends ApiTestCase
{
    use PenugasanFixtures;

    private $team;
    private $lead;
    private $dimas;
    private $sari;
    private $andi;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->team = $this->division(Organization::factory()->create(), 'Divisi Database');
        $this->lead = $this->member($this->team, 'team-lead', ['name' => 'Budi Santoso']);
        $this->dimas = $this->member($this->team, 'engineer-staff', ['name' => 'Dimas Akbar']);
        $this->sari = $this->member($this->team, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $this->andi = $this->member($this->team, 'engineer-staff', ['name' => 'Andi Pratama']);

        // Beban awal: lead 3, sari 1, andi 2 → urutan ringan: sari, andi, lead.
        foreach (range(1, 3) as $_) {
            $this->activeTicketFor($this->lead, ['team_group_id' => $this->team->id]);
        }
        $this->activeTicketFor($this->sari, ['team_group_id' => $this->team->id]);
        $this->activeTicketFor($this->andi, ['team_group_id' => $this->team->id]);
        $this->activeTicketFor($this->andi, ['team_group_id' => $this->team->id]);

        UserUnavailability::create(['user_id' => $this->dimas->id, 'until_date' => now('Asia/Jakarta')->addDays(3)->toDateString(), 'reason' => 'Cuti']);
    }

    private function dimasTicket(string $priority, string $createdAgo, array $attrs = []): Ticket
    {
        return $this->activeTicketFor($this->dimas, array_merge([
            'team_group_id' => $this->team->id,
            'priority'      => $priority,
            'created_at'    => now()->modify("-{$createdAgo}"),
        ], $attrs));
    }

    private function url(): string
    {
        return "/api/portal/teams/{$this->team->id}/members/{$this->dimas->id}/reassign";
    }

    public function test_lists_active_tickets_of_the_member_in_this_division_only(): void
    {
        $mine = $this->dimasTicket('high', '2 days');
        $this->dimasTicket('normal', '1 day', ['status' => 'closed']);
        $this->activeTicketFor($this->dimas, ['team_group_id' => $this->division(Organization::factory()->create())->id]);
        Sanctum::actingAs($this->lead);

        $rows = $this->getJson("/api/portal/teams/{$this->team->id}/members/{$this->dimas->id}/tickets")->assertOk()->json('data');

        $this->assertSame([$mine->id], array_column($rows, 'id'));
        $this->assertSame('high', $rows[0]['priority']);
    }

    public function test_auto_plan_starts_with_highest_priority_and_recounts_load(): void
    {
        $low = $this->dimasTicket('low', '5 days');
        $high = $this->dimasTicket('high', '1 day');
        $normalOld = $this->dimasTicket('normal', '4 days');
        $normalNew = $this->dimasTicket('normal', '2 days');
        Sanctum::actingAs($this->lead);

        $plan = $this->postJson($this->url(), [
            'ticket_ids' => [$low->id, $high->id, $normalOld->id, $normalNew->id], 'mode' => 'auto', 'dry_run' => true,
        ])->assertOk()->json('data');

        // Beban awal lead 3, sari 1, andi 2; belum ada yang pernah dapat tiket lewat riwayat.
        // high → sari (1→2). normalOld → sari & andi seri 2; andi belum pernah dapat → andi (2→3).
        // normalNew → sari (2→3). low → semua 3; lead satu-satunya yang belum pernah dapat → lead (3→4).
        $this->assertSame([$high->id, $normalOld->id, $normalNew->id, $low->id], array_column($plan, 'ticket_id'));
        $this->assertSame(
            [[$this->sari->id, 2], [$this->andi->id, 3], [$this->sari->id, 3], [$this->lead->id, 4]],
            array_map(fn ($p) => [$p['to_user_id'], $p['to_active_after']], $plan)
        );
        $this->assertSame('Sari Wulandari', $plan[0]['to_name']);
        // dry_run tidak menulis apa pun.
        $this->assertSame($this->dimas->id, (int) $high->fresh()->assigned_to);
        $this->assertSame(0, TicketEvent::where('type', TicketEvent::PIC_CHANGED)->count());
    }

    public function test_one_mode_executes_records_history_and_emails(): void
    {
        $a = $this->dimasTicket('high', '1 day');
        $b = $this->dimasTicket('low', '3 days');
        Sanctum::actingAs($this->lead);

        $this->postJson($this->url(), ['ticket_ids' => [$a->id, $b->id], 'mode' => 'one', 'to_user_id' => $this->andi->id])
            ->assertOk()->assertJsonPath('message', '2 tiket dialihkan.');

        foreach ([$a, $b] as $t) {
            $this->assertSame($this->andi->id, (int) $t->fresh()->assigned_to);
            $ev = TicketEvent::where('ticket_id', $t->id)->where('type', TicketEvent::PIC_CHANGED)->firstOrFail();
            $this->assertSame($this->dimas->id, (int) $ev->from_user_id);
            $this->assertSame($this->lead->id, (int) $ev->actor_id);
            $this->assertSame('Cuti', $ev->reason);
            $this->assertSame('Dialihkan dari Dimas Akbar', $ev->note);
        }
        Notification::assertSentToTimes($this->andi, TicketAssignedNotification::class, 2);
    }

    public function test_reason_is_beban_kerja_when_member_is_available(): void
    {
        UserUnavailability::query()->update(['ended_at' => now()]);
        $a = $this->dimasTicket('high', '1 day');
        Sanctum::actingAs($this->lead);

        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'auto'])->assertOk();

        $this->assertSame('Beban kerja', TicketEvent::where('ticket_id', $a->id)->where('type', TicketEvent::PIC_CHANGED)->value('reason'));
    }

    public function test_foreign_ticket_rejects_everything_without_changes(): void
    {
        $a = $this->dimasTicket('high', '1 day');
        $notDimas = $this->activeTicketFor($this->sari, ['team_group_id' => $this->team->id]);
        Sanctum::actingAs($this->lead);

        $this->postJson($this->url(), ['ticket_ids' => [$a->id, $notDimas->id], 'mode' => 'auto'])
            ->assertStatus(422)->assertJsonPath('message', 'Ada tiket yang bukan tiket aktif Dimas Akbar di divisi ini.');

        $this->assertSame($this->dimas->id, (int) $a->fresh()->assigned_to);
        $this->assertSame(0, TicketEvent::where('type', TicketEvent::PIC_CHANGED)->count());
    }

    public function test_target_must_be_available_member_and_someone_must_be_available(): void
    {
        $a = $this->dimasTicket('high', '1 day');
        UserUnavailability::create(['user_id' => $this->andi->id, 'until_date' => now('Asia/Jakarta')->toDateString(), 'reason' => 'Sakit']);
        Sanctum::actingAs($this->lead);

        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'one', 'to_user_id' => $this->andi->id])
            ->assertStatus(422)->assertJsonPath('message', 'Tujuan harus anggota divisi ini yang tersedia.');
        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'one', 'to_user_id' => $this->dimas->id])
            ->assertStatus(422);

        foreach ([$this->sari, $this->lead] as $u) {
            UserUnavailability::create(['user_id' => $u->id, 'until_date' => now('Asia/Jakarta')->toDateString(), 'reason' => 'Dinas luar']);
        }
        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'auto'])
            ->assertStatus(422)->assertJsonPath('message', 'Tidak ada anggota lain yang tersedia di divisi ini.');
    }

    public function test_only_team_lead_of_the_division_or_superadmin(): void
    {
        $a = $this->dimasTicket('high', '1 day');
        $otherLead = $this->member($this->division(Organization::factory()->create()), 'team-lead');

        Sanctum::actingAs($otherLead);
        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'auto', 'dry_run' => true])->assertForbidden();
        $this->getJson("/api/portal/teams/{$this->team->id}/members/{$this->dimas->id}/tickets")->assertForbidden();

        Sanctum::actingAs($this->sari);
        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'auto', 'dry_run' => true])->assertForbidden();

        $this->actingAsRole('superadmin');
        $this->postJson($this->url(), ['ticket_ids' => [$a->id], 'mode' => 'auto'])->assertOk();
        $this->assertNotSame($this->dimas->id, (int) $a->fresh()->assigned_to);
    }

    public function test_ticket_changed_after_planning_aborts_everything(): void
    {
        $a = $this->dimasTicket('high', '1 day');
        $b = $this->dimasTicket('low', '2 days');
        // Rencana dihitung, lalu tiket b ditutup orang lain sebelum eksekusi.
        $this->app->bind(\App\Services\Assignment\ReassignPlanner::class, fn ($app) => new class($app->make(\App\Services\Assignment\PicPicker::class), $b->id) extends \App\Services\Assignment\ReassignPlanner {
            public function __construct(\App\Services\Assignment\PicPicker $p, private int $closeId)
            {
                parent::__construct($p);
            }

            public function plan(int $teamId, int $fromUserId, \Illuminate\Support\Collection $tickets, string $mode, ?int $toUserId): array
            {
                $plan = parent::plan($teamId, $fromUserId, $tickets, $mode, $toUserId);
                Ticket::whereKey($this->closeId)->update(['status' => 'closed']);

                return $plan;
            }
        });
        Sanctum::actingAs($this->lead);

        $this->postJson($this->url(), ['ticket_ids' => [$a->id, $b->id], 'mode' => 'auto'])
            ->assertStatus(422)->assertJsonPath('message', 'Sebagian tiket baru saja berubah. Muat ulang lalu coba lagi.');

        $this->assertSame($this->dimas->id, (int) $a->fresh()->assigned_to);
        $this->assertSame(0, TicketEvent::where('type', TicketEvent::PIC_CHANGED)->count());
    }

    public function test_validation(): void
    {
        Sanctum::actingAs($this->lead);
        $this->postJson($this->url(), ['ticket_ids' => [], 'mode' => 'auto'])->assertStatus(422)->assertJsonValidationErrors('ticket_ids');
        $this->postJson($this->url(), ['ticket_ids' => [1], 'mode' => 'acak'])->assertStatus(422)->assertJsonValidationErrors('mode');
        $this->postJson($this->url(), ['ticket_ids' => [1], 'mode' => 'one'])->assertStatus(422)->assertJsonValidationErrors('to_user_id');
    }
}
