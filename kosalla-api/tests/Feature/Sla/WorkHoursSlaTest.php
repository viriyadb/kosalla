<?php

namespace Tests\Feature\Sla;

use App\Models\Organization;
use App\Models\SlaSetting;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Services\Sla\SlaReportService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Tiket yang sudah ditutup dan berjam pengerjaan dinilai sebagai satu giliran Viriya dari jam itu. */
class WorkHoursSlaTest extends ApiTestCase
{
    use PenugasanFixtures;

    private Organization $org;

    private TeamGroup $team;

    private User $andi;

    private User $admin;

    private User $cust;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        // Senin 28 Des 2026 12.00 WIB.
        Carbon::setTestNow(Carbon::parse('2026-12-28 05:00:00', 'UTC'));
        SlaSetting::query()->delete();
        SlaSetting::create(['viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 2, 'customer_unit' => 'hari', 'business_hours' => true]);

        [$this->org, $location] = $this->orgWithContract();
        $this->team = $this->division($this->org);
        $this->andi = $this->member($this->team);
        $this->admin = $this->userWithRole('superadmin');
        $this->cust = $this->customer($this->org, $location);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function wib(string $s): Carbon
    {
        return Carbon::parse($s, 'Asia/Jakarta')->utc();
    }

    /** Dibuat 09.00, staf membalas 09.03, customer 09.05, ditutup 09.07 (WIB) pada $day; $closed = false → masih terbuka. */
    private function ticket(?int $workMinutes, string $day = '2026-12-28', bool $closed = true, array $attrs = []): Ticket
    {
        $t = Ticket::factory()->create([
            'organization_id' => $this->org->id, 'created_by' => $this->cust->id,
            'team_group_id' => $this->team->id, 'assigned_to' => $this->andi->id,
            'status' => $closed ? 'closed' : 'open', 'closed_at' => $closed ? $this->wib("{$day} 09:07") : null,
        ]);
        $t->forceFill(['created_at' => $this->wib("{$day} 09:00"), 'work_minutes' => $workMinutes] + $attrs)->save();
        foreach ([['09:03', $this->andi], ['09:05', $this->cust]] as [$at, $by]) {
            TicketComment::create(['ticket_id' => $t->id, 'user_id' => $by->id, 'body' => 'x', 'is_internal' => false, 'sla_hold' => false])
                ->forceFill(['created_at' => $this->wib("{$day} {$at}")])->save();
        }

        return $t;
    }

    private function sla(Ticket $t): array
    {
        Sanctum::actingAs($this->admin);

        return $this->getJson("/api/portal/tickets/{$t->id}/sla")->assertOk()->json('data');
    }

    /** Baris penilaian organisasi uji. */
    private function assessment(int $days = 30): array
    {
        Sanctum::actingAs($this->admin);

        return collect($this->getJson("/api/portal/sla/assessment?days={$days}")->assertOk()->json('data'))
            ->firstWhere('organization_id', $this->org->id);
    }

    public function test_tiket_berjam_manual_menjadi_satu_giliran_viriya(): void
    {
        $data = $this->sla($this->ticket(210));

        $closedIso = $this->wib('2026-12-28 09:07')->toISOString();
        $this->assertEquals([
            'side' => 'viriya', 'start' => $closedIso, 'end' => $closedIso, 'running' => false,
            'minutes' => 210, 'target_minutes' => 240, 'status' => 'on_time', 'manual' => true,
        ], $data['turns'][0]);

        $original = array_slice($data['turns'], 1);
        $this->assertSame(['viriya', 'customer', 'viriya'], array_column($original, 'side'));
        $this->assertSame([3, 2, 2], array_column($original, 'minutes'));
        foreach ($original as $turn) {
            $this->assertSame('not_scored', $turn['status']);
            $this->assertTrue($turn['replaced']);
            $this->assertArrayNotHasKey('manual', $turn);
        }

        $this->assertSame(['viriya' => 240, 'customer' => 2 * 540], $data['target_minutes']);
        $this->assertSame(['viriya' => '4 jam kerja', 'customer' => '2 hari kerja'], $data['targets']);
    }

    public function test_rentang_semua_memuat_giliran_lebih_dari_setahun_lalu(): void
    {
        $this->ticket(210);
        $this->travelTo($this->wib('2028-06-01 09:00'));

        $this->assertSame(0, $this->assessment(366)['viriya']['turns']);
        Sanctum::actingAs($this->admin);
        $res = $this->getJson('/api/portal/sla/assessment?days=all')->assertOk();
        $this->assertNull($res->json('days'));
        $this->assertSame(1, collect($res->json('data'))->firstWhere('organization_id', $this->org->id)['viriya']['turns']);
    }

    public function test_tepat_di_target_tepat_waktu_satu_menit_lebih_lewat(): void
    {
        $this->assertSame('on_time', $this->sla($this->ticket(240))['turns'][0]['status']);
        $this->assertSame('late', $this->sla($this->ticket(241))['turns'][0]['status']);

        $viriya = $this->assessment()['viriya'];
        $this->assertSame([2, 1, 50, 2], [$viriya['turns'], $viriya['on_time'], $viriya['pct'], $viriya['manual']]);
    }

    public function test_jam_akhir_pekan_tidak_dipotong_jam_kerja(): void
    {
        // Sabtu 26 Des 2026: giliran aslinya 0 menit kerja.
        $turns = $this->sla($this->ticket(300, '2026-12-26', true, ['work_date' => '2026-12-26']))['turns'];

        $this->assertSame([300, 'late'], [$turns[0]['minutes'], $turns[0]['status']]);
        $this->assertSame(0, $turns[1]['minutes']);
    }

    public function test_penilaian_per_organisasi_memakai_giliran_manual_saja(): void
    {
        $this->ticket(210);

        $row = $this->assessment();

        $this->assertEquals(['turns' => 1, 'on_time' => 1, 'pct' => 100, 'avg_minutes' => 210, 'manual' => 1], $row['viriya']);
        $this->assertEquals(['turns' => 0, 'on_time' => 0, 'pct' => null, 'avg_minutes' => null, 'manual' => 0], $row['customer']);
    }

    public function test_penilaian_mencampur_tiket_manual_dan_tiket_biasa(): void
    {
        $this->ticket(300);
        $this->ticket(null);

        $row = $this->assessment();

        // Manual 300 (lewat) + giliran asli tiket biasa 3 dan 2 menit.
        $this->assertEquals(['turns' => 3, 'on_time' => 2, 'pct' => 67, 'avg_minutes' => 102, 'manual' => 1], $row['viriya']);
        $this->assertEquals(['turns' => 1, 'on_time' => 1, 'pct' => 100, 'avg_minutes' => 2, 'manual' => 0], $row['customer']);
    }

    public function test_tiket_manual_di_luar_rentang_tidak_dihitung(): void
    {
        $this->ticket(210)->forceFill(['closed_at' => now()->subDays(40)])->save();
        $this->assertSame(0, $this->assessment()['viriya']['turns']);
        $this->assertSame(1, $this->assessment(41)['viriya']['turns']);
    }

    public function test_batas_awal_rentang_ikut_dihitung_satu_detik_sebelumnya_tidak(): void
    {
        $t = $this->ticket(210, '2026-11-20');

        $t->forceFill(['closed_at' => now()->subDays(30)])->save();
        $this->assertSame(1, $this->assessment()['viriya']['manual']);

        $t->forceFill(['closed_at' => now()->subDays(30)->subSecond()])->save();
        $this->assertSame(0, $this->assessment()['viriya']['manual']);
    }

    /** Data lama: status closed tanpa closed_at → waktu tutup = updated_at, juga untuk rentang tanggal. */
    public function test_tertutup_tanpa_closed_at_memakai_updated_at(): void
    {
        $t = $this->ticket(210, '2026-11-02', true, ['closed_at' => null]);

        DB::table('tickets')->where('id', $t->id)->update(['updated_at' => now()->subDays(40)]);
        $this->assertSame(now()->subDays(40)->toISOString(), $this->sla($t)['turns'][0]['end']);
        $this->assertSame(0, $this->assessment()['viriya']['turns']);

        DB::table('tickets')->where('id', $t->id)->update(['updated_at' => now()->subDays(5)]);
        $this->assertSame(1, $this->assessment()['viriya']['manual']);
    }

    public function test_tiket_biasa_tertutup_tanpa_closed_at_berakhir_di_updated_at(): void
    {
        // Data lama: status closed tanpa closed_at dan tanpa jam pengerjaan. Giliran terakhir
        // berakhir di updated_at, bukan "sekarang", jadi tidak selamanya masuk rentang.
        $t = $this->ticket(null, '2026-11-02', true, ['closed_at' => null]);

        DB::table('tickets')->where('id', $t->id)->update(['updated_at' => now()->subDays(40)]);
        $turns = $this->sla($t)['turns'];
        $this->assertSame(now()->subDays(40)->toISOString(), end($turns)['end']);
        $this->assertFalse(end($turns)['running']);
        $this->assertSame(0, $this->assessment()['viriya']['turns']);

        DB::table('tickets')->where('id', $t->id)->update(['updated_at' => now()->subDays(5)]);
        $row = $this->assessment();
        $this->assertSame([1, 0, 0], [$row['viriya']['turns'], $row['viriya']['on_time'], $row['viriya']['manual']]);
    }

    public function test_giliran_asli_yang_terlambat_digantikan_jam_pengerjaan(): void
    {
        // Tiket dibuat Senin 14 Des, baru dibalas Senin 21 Des: giliran Viriya pertama lewat target.
        $t = $this->ticket(null, '2026-12-21');
        $t->forceFill(['created_at' => $this->wib('2026-12-14 09:00')])->save();
        $this->assertSame('late', $this->sla($t)['turns'][0]['status']);
        $this->assertSame([2, 1], [$this->assessment()['viriya']['turns'], $this->assessment()['viriya']['on_time']]);

        $t->forceFill(['work_minutes' => 30])->save();
        $turns = $this->sla($t)['turns'];
        $this->assertSame([true, 30, 'on_time'], [$turns[0]['manual'], $turns[0]['minutes'], $turns[0]['status']]);
        foreach (array_slice($turns, 1) as $turn) {
            $this->assertSame('not_scored', $turn['status']);
            $this->assertTrue($turn['replaced']);
        }
        $row = $this->assessment();
        $this->assertSame([1, 1, 1], [$row['viriya']['turns'], $row['viriya']['on_time'], $row['viriya']['manual']]);
        $this->assertSame(0, $row['customer']['turns']);
    }

    public function test_tiket_tertutup_tanpa_jam_pengerjaan_tetap_per_giliran(): void
    {
        $turns = $this->sla($this->ticket(null))['turns'];

        $this->assertSame(['viriya', 'customer', 'viriya'], array_column($turns, 'side'));
        $this->assertSame(['on_time', 'on_time', 'on_time'], array_column($turns, 'status'));
        foreach ($turns as $turn) {
            $this->assertArrayNotHasKey('manual', $turn);
            $this->assertArrayNotHasKey('replaced', $turn);
        }

        $row = $this->assessment();
        $this->assertSame([2, 0], [$row['viriya']['turns'], $row['viriya']['manual']]);
        $this->assertSame([1, 0], [$row['customer']['turns'], $row['customer']['manual']]);
    }

    public function test_tiket_terbuka_belum_memakai_jam_pengerjaan_sampai_ditutup(): void
    {
        // Giliran Viriya berjalan sejak Kamis 24 Des 09.05 → sudah lewat target 4 jam kerja.
        $t = $this->ticket(null, '2026-12-24', false);
        $report = app(SlaReportService::class);
        $snapshot = fn () => [
            $report->ticketTurns($t->fresh()),
            $report->runningTurns([$t->fresh()]),
            collect($report->overdue())->where('ticket_id', $t->id)->values()->all(),
            $this->assessment(),
        ];
        $before = $snapshot();
        $this->assertTrue(end($before[0])['running']);
        $this->assertTrue($before[1][$t->id]['late']);
        $this->assertCount(1, $before[2]);

        $t->forceFill(['work_minutes' => 210])->save();

        $this->assertSame($before, $snapshot());
        $this->assertFalse($report->usesWorkHours($t->fresh()));

        Sanctum::actingAs($this->andi);
        $this->patchJson("/api/tickets/{$t->id}/close")->assertOk();

        $this->assertTrue($report->usesWorkHours($t->fresh()));
        $turn = $this->sla($t)['turns'][0];
        $this->assertSame([true, 210, 'on_time'], [$turn['manual'], $turn['minutes'], $turn['status']]);
        $this->assertSame([1, 1, 1], array_values(array_intersect_key($this->assessment()['viriya'], array_flip(['turns', 'on_time', 'manual']))));
        $this->assertSame([], $report->runningTurns([$t->fresh()]));
    }

    public function test_tiket_internal_mengabaikan_work_minutes(): void
    {
        $t = $this->ticket(210, '2026-12-28', true, ['is_internal' => true]);
        $t = Ticket::internal()->findOrFail($t->id);
        $report = app(SlaReportService::class);

        $this->assertFalse($report->usesWorkHours($t));
        foreach ($report->ticketTurns($t) as $turn) {
            $this->assertArrayNotHasKey('manual', $turn);
            $this->assertArrayNotHasKey('replaced', $turn);
        }
        $this->assertSame([0, 0], [$this->assessment()['viriya']['turns'], $this->assessment()['viriya']['manual']]);
    }
}
