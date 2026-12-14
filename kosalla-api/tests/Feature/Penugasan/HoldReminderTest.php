<?php

namespace Tests\Feature\Penugasan;

use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Services\Sla\HoldReminderService;
use App\Services\Sla\SlaReportService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E B3: pengingat "Masih kami kerjakan" ke PIC + Team Lead (tidak dinilai). */
class HoldReminderTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        $this->at('2026-12-01 08:30'); // Selasa

        [$org] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari']);
        $dina = $this->member($db, 'team-lead', ['name' => 'Dina']);
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $t = Ticket::factory()->create([
            'organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open',
            'team_group_id' => $db->id, 'assigned_to' => $sari->id, 'ticket_number' => 'TCK-HOLD-1',
        ]);
        $this->s = compact('org', 'db', 'sari', 'dina', 'cust', 't');
        $this->say('2026-12-01 09:00', $sari, true);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Waktu WIB → test-now UTC. */
    private function at(string $wib): void
    {
        Carbon::setTestNow(Carbon::parse($wib, 'Asia/Jakarta')->utc());
    }

    private function say(string $wib, User $by, bool $hold = false): void
    {
        $this->at($wib);
        TicketComment::create(['ticket_id' => $this->s['t']->id, 'user_id' => $by->id, 'body' => 'x', 'is_internal' => false, 'sla_hold' => $hold]);
    }

    private function reminders(User $u): int
    {
        return $u->fresh()->notifications()->get()->filter(fn ($n) => ($n->data['kind'] ?? null) === 'hold_reminder')->count();
    }

    private function remind(string $wib): int
    {
        $this->at($wib);

        return app(HoldReminderService::class)->run(now());
    }

    public function test_reminds_pic_and_lead_after_one_work_day_once(): void
    {
        $this->assertSame(1, $this->remind('2026-12-02 09:30'));
        $this->assertSame(1, $this->reminders($this->s['sari']));
        $this->assertSame(1, $this->reminders($this->s['dina']));
        $n = $this->s['sari']->fresh()->notifications()->first();
        $this->assertSame('Belum ada kabar ke customer sejak kemarin', $n->data['title']);
        $this->assertSame('TCK-HOLD-1 · balasan terakhir "Masih kami kerjakan". Kirim pembaruan ke customer.', $n->data['message']);

        $this->assertSame(0, $this->remind('2026-12-02 10:30'));
        $this->assertSame(1, $this->reminders($this->s['sari']));
    }

    public function test_not_before_threshold(): void
    {
        $this->assertSame(0, $this->remind('2026-12-01 16:00'));
        $this->assertSame(0, $this->reminders($this->s['sari']));
    }

    public function test_new_work_turn_can_remind_again(): void
    {
        $this->remind('2026-12-02 09:30');
        $this->say('2026-12-02 10:00', $this->s['sari']);
        $this->say('2026-12-02 11:00', $this->s['cust']);
        $this->say('2026-12-02 11:30', $this->s['sari'], true);

        $this->assertSame(1, $this->remind('2026-12-03 12:00'));
        $this->assertSame(2, $this->reminders($this->s['sari']));
    }

    public function test_setting_two_days(): void
    {
        SlaSetting::query()->delete();
        SlaSetting::create(['hold_reminder_days' => 2]);

        $this->assertSame(0, $this->remind('2026-12-02 09:30'));
        $this->assertSame(1, $this->remind('2026-12-03 09:30'));
        $n = $this->s['sari']->fresh()->notifications()->first();
        $this->assertSame('Belum ada kabar ke customer sejak 2 hari kerja', $n->data['title']);
    }

    public function test_does_not_change_sla_status(): void
    {
        $this->remind('2026-12-02 09:30');

        $turns = app(SlaReportService::class)->ticketTurns($this->s['t']->fresh());
        $last = end($turns);
        $this->assertSame('work', $last['side']);
        $this->assertSame('not_scored', $last['status']);
    }

    public function test_closed_ticket_is_ignored(): void
    {
        $this->s['t']->forceFill(['status' => 'closed', 'closed_at' => now()])->save();

        $this->assertSame(0, $this->remind('2026-12-02 09:30'));
    }

    public function test_settings_api_validates_and_returns_hold_reminder_days(): void
    {
        Sanctum::actingAs($this->userWithRole('superadmin'));
        $base = ['viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 3, 'customer_unit' => 'hari', 'business_hours' => true];

        $this->putJson('/api/portal/sla/settings', $base + ['hold_reminder_days' => 0])->assertStatus(422);
        $this->putJson('/api/portal/sla/settings', $base + ['hold_reminder_days' => 3])->assertOk()->assertJsonPath('data.hold_reminder_days', 3);
        $this->getJson('/api/portal/sla/settings')->assertOk()->assertJsonPath('data.hold_reminder_days', 3);
    }

    public function test_command_is_scheduled_every_ten_minutes(): void
    {
        $event = collect(app(Schedule::class)->events())->first(fn ($e) => str_contains((string) $e->command, 'tickets:hold-reminder'));

        $this->assertNotNull($event);
        $this->assertSame('*/10 * * * *', $event->expression);
        $this->artisan('tickets:hold-reminder')->assertSuccessful();
    }
}
