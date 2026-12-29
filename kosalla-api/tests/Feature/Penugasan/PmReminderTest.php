<?php

namespace Tests\Feature\Penugasan;

use App\Models\Project;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Assignment\PmReminderService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E B6: pengingat PM + kartu "Menunggu distribusi" di Tiket Saya. */
class PmReminderTest extends ApiTestCase
{
    use PenugasanFixtures;

    private User $pm;
    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        $this->at('2026-12-01 08:00'); // Selasa
        [$org] = $this->orgWithContract();
        $this->pm = $this->userWithRole('viriyastaff', ['name' => 'Rina PM']);
        $this->project = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $this->pm->id, 'is_active' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function at(string $wib): void
    {
        Carbon::setTestNow(Carbon::parse($wib, 'Asia/Jakarta')->utc());
    }

    private function queued(string $wib, array $attrs = []): Ticket
    {
        $this->at($wib);
        $t = Ticket::factory()->create(array_merge([
            'organization_id' => $this->project->organization_id, 'project_id' => $this->project->id,
            'team_group_id' => null, 'assigned_to' => null, 'status' => 'open', 'priority' => 'high',
            'subject' => 'Laporan mutasi kosong',
        ], $attrs));
        TicketEvent::record($t, TicketEvent::PM_QUEUED, ['to_user_id' => $this->project->pm_user_id]);

        return $t;
    }

    private function reminders(User $u): int
    {
        return $u->fresh()->notifications()->get()->filter(fn ($n) => ($n->data['kind'] ?? null) === 'pm_reminder')->count();
    }

    private function remind(string $wib): int
    {
        $this->at($wib);

        return app(PmReminderService::class)->run(now());
    }

    public function test_reminds_the_pm_once_after_two_work_hours(): void
    {
        $t = $this->queued('2026-12-01 09:00');

        $this->assertSame(0, $this->remind('2026-12-01 10:00'));
        $this->assertSame(1, $this->remind('2026-12-01 12:00'));
        $this->assertSame(0, $this->remind('2026-12-01 13:00'));
        $this->assertSame(1, $this->reminders($this->pm));
        $n = $this->pm->fresh()->notifications()->get()->first(fn ($n) => ($n->data['kind'] ?? null) === 'pm_reminder');
        $this->assertSame('Tiket proyek menunggu distribusi 2 jam', $n->data['title']);
        $this->assertSame("{$t->ticket_number} · Migrasi Data Gudang · prioritas Tinggi", $n->data['message']);
    }

    public function test_distributed_ticket_is_not_reminded(): void
    {
        $t = $this->queued('2026-12-01 09:00');
        $t->forceFill(['team_group_id' => $this->division(\App\Models\Organization::find($this->project->organization_id))->id])->save();

        $this->assertSame(0, $this->remind('2026-12-01 12:00'));
    }

    public function test_new_pm_can_be_reminded_again(): void
    {
        $t = $this->queued('2026-12-01 09:00');
        $this->remind('2026-12-01 12:00');

        $new = $this->userWithRole('viriyastaff');
        $this->project->update(['pm_user_id' => $new->id]);
        $this->at('2026-12-01 12:30');
        TicketEvent::record($t, TicketEvent::PM_QUEUED, ['to_user_id' => $new->id]);

        $this->assertSame(1, $this->remind('2026-12-01 15:00'));
        $this->assertSame(1, $this->reminders($new));
    }

    public function test_my_tickets_shows_awaiting_distribution_for_pm_only(): void
    {
        $old = $this->queued('2026-12-01 09:00');
        $this->queued('2026-12-01 10:00');
        $this->at('2026-12-01 12:00');

        Sanctum::actingAs($this->pm);
        $res = $this->getJson('/api/portal/my-tickets')->assertOk()->json('awaiting_distribution');
        $this->assertSame(2, $res['count']);
        $this->assertSame($old->id, $res['oldest']['id']);
        $this->assertSame('Laporan mutasi kosong', $res['oldest']['subject']);

        Sanctum::actingAs($this->userWithRole('viriyastaff'));
        $this->assertNull($this->getJson('/api/portal/my-tickets')->assertOk()->json('awaiting_distribution'));
    }

    public function test_command_is_scheduled_every_ten_minutes(): void
    {
        $event = collect(app(Schedule::class)->events())->first(fn ($e) => str_contains((string) $e->command, 'tickets:pm-reminder'));

        $this->assertNotNull($event);
        $this->assertSame('*/10 * * * *', $event->expression);
        $this->artisan('tickets:pm-reminder')->assertSuccessful();
    }
}
