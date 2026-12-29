<?php

namespace Tests\Feature\Notification;

use App\Models\Organization;
use App\Models\Project;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Models\UserUnavailability;
use App\Notifications\CeoDailyDigestNotification;
use App\Services\CeoDigestService;
use App\Services\Sla\SlaReportService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E B8b: ringkasan harian tiket untuk CEO. */
class CeoDigestTest extends ApiTestCase
{
    private Organization $org;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test/']);
        // Kamis 10 Des 2026, 17.00 WIB.
        Carbon::setTestNow(Carbon::parse('2026-12-10 10:00:00', 'UTC'));
        $this->org = Organization::factory()->create(['name' => 'PT Uji Gelombang']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function ticket(string $createdUtc, array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'organization_id' => $this->org->id,
            'status' => 'open',
            'created_at' => Carbon::parse($createdUtc, 'UTC'),
        ], $attrs));
    }

    private function onLeave(string $name): User
    {
        $u = $this->userWithRole('viriyastaff', ['name' => $name]);
        UserUnavailability::create(['user_id' => $u->id, 'until_date' => '2026-12-11', 'reason' => 'Cuti']);

        return $u;
    }

    private function queued(string $atUtc): Ticket
    {
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina PM']);
        $project = Project::create(['organization_id' => $this->org->id, 'name' => 'Migrasi Gudang ' . uniqid(), 'pm_user_id' => $pm->id, 'is_active' => true]);
        $t = $this->ticket($atUtc, ['project_id' => $project->id]);
        TicketEvent::record($t, TicketEvent::PM_QUEUED, ['to_user_id' => $pm->id, 'created_at' => Carbon::parse($atUtc, 'UTC')]);

        return $t;
    }

    private function build(): array
    {
        return app(CeoDigestService::class)->build(now());
    }

    public function test_counts(): void
    {
        $this->ticket('2026-12-10 01:00:00');                        // hari ini 08.00 WIB
        $this->ticket('2026-12-10 02:00:00');                        // hari ini 09.00 WIB
        $this->ticket('2026-12-09 03:00:00');                        // kemarin, masih terbuka
        $this->ticket('2026-12-09 03:00:00', ['status' => 'closed', 'closed_at' => Carbon::parse('2026-12-10 05:00:00', 'UTC')]);
        $this->ticket('2026-12-09 16:30:00');                        // 23.30 WIB kemarin → bukan hari ini

        $counts = $this->build()['counts'];

        $this->assertSame(2, $counts['new']);
        $this->assertSame(1, $counts['closed']);
        $this->assertSame(4, $counts['open']);
        $this->assertSame(count(app(SlaReportService::class)->overdue()), $counts['late']);
    }

    public function test_attention_order_and_dedup(): void
    {
        $late = $this->ticket('2026-12-08 02:00:00', ['assigned_to' => $this->onLeave('Andi Engineer')->id]);
        $queue = $this->queued('2026-12-10 07:00:00');               // 14.00 WIB → 3 jam kerja
        $away = $this->ticket('2026-12-10 08:00:00', ['assigned_to' => $this->onLeave('Dina DBA')->id]); // 2 jam, belum lewat target

        $rows = $this->build()['attention'];

        $this->assertSame([$late->id, $queue->id, $away->id], array_column($rows, 'ticket_id'));
        $this->assertSame(['late', 'queue', 'away'], array_column($rows, 'tone'));
        $this->assertSame('Lewat target', $rows[0]['tag']);
        $this->assertSame('Belum ada PIC', $rows[1]['tag']);
        $this->assertSame('Cuti s.d. 11 Des', $rows[2]['tag']);
        $this->assertStringContainsString('Dina DBA', $rows[2]['line']);
    }

    public function test_queue_under_two_work_hours_not_listed(): void
    {
        $this->queued('2026-12-10 09:00:00');                        // 16.00 WIB → 1 jam

        $this->assertSame([], $this->build()['attention']);
    }

    public function test_max_ten_rows(): void
    {
        for ($i = 0; $i < 12; $i++) {
            $this->ticket('2026-12-08 02:00:00');
        }

        $this->assertCount(CeoDigestService::MAX_ROWS, $this->build()['attention']);
        $this->assertSame(10, CeoDigestService::MAX_ROWS);
    }

    public function test_command_sends_to_ceo_only_on_workday(): void
    {
        Notification::fake();
        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        $exCeo = $this->userWithRole('viriyastaff', ['is_ceo' => true, 'deactivated_at' => now()]);
        $admin = $this->userWithRole('superadmin');
        $staff = $this->userWithRole('viriyastaff');

        $this->artisan('tickets:ceo-digest')->assertSuccessful();

        Notification::assertSentTo($ceo, CeoDailyDigestNotification::class);
        Notification::assertNotSentTo($exCeo, CeoDailyDigestNotification::class);
        Notification::assertNotSentTo($admin, CeoDailyDigestNotification::class);
        Notification::assertNotSentTo($staff, CeoDailyDigestNotification::class);
    }

    public function test_command_skips_weekend_and_holiday(): void
    {
        Notification::fake();
        $this->userWithRole('viriyastaff', ['is_ceo' => true]);

        Carbon::setTestNow(Carbon::parse('2026-12-12 10:00:00', 'UTC')); // Sabtu
        $this->artisan('tickets:ceo-digest')->assertSuccessful();
        Notification::assertNothingSent();

        SlaSetting::query()->delete();
        SlaSetting::create(['holidays' => ['2026-12-10']]);
        Carbon::setTestNow(Carbon::parse('2026-12-10 10:00:00', 'UTC')); // Kamis, libur
        $this->artisan('tickets:ceo-digest')->assertSuccessful();
        Notification::assertNothingSent();
    }

    public function test_mail_content(): void
    {
        $this->ticket('2026-12-08 02:00:00', ['subject' => 'Database lambat setelah update']);
        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        $html = (string) (new CeoDailyDigestNotification($this->build(), now()))->toMail($ceo)->render();

        foreach (['KOSALLA', 'Ringkasan harian', 'Tiket hari ini · Kamis, 10 Des 2026', 'Tiket baru', 'Selesai',
            'Masih terbuka', 'Lewat target', 'Perlu perhatian', 'Database lambat setelah update', 'Buka Dashboard',
            'https://kosalla.test/portal', 'karena Anda CEO di Kosalla'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }

        $empty = (string) (new CeoDailyDigestNotification(['counts' => ['new' => 0, 'closed' => 0, 'open' => 0, 'late' => 0], 'attention' => []], now()))
            ->toMail($ceo)->render();
        $this->assertStringContainsString('Tidak ada tiket yang perlu perhatian.', $empty);
    }

    public function test_scheduled_daily_1700_wib(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($e) => str_contains((string) $e->command, 'tickets:ceo-digest'));

        $this->assertNotNull($event);
        $this->assertSame('0 17 * * *', $event->expression);
        $this->assertSame('Asia/Jakarta', (string) $event->timezone);
    }
}
