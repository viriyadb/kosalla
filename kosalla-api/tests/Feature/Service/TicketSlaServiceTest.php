<?php

namespace Tests\Feature\Service;

use App\Models\Ticket;
use App\Services\TicketSlaService;
use Carbon\Carbon;
use Tests\Feature\ApiTestCase;

class TicketSlaServiceTest extends ApiTestCase
{
    private TicketSlaService $svc;
    private Carbon $now;

    protected function setUp(): void
    {
        parent::setUp();
        $this->svc = app(TicketSlaService::class);
        // Pin target to the default 4 hours and a fixed "now" for determinism.
        config(['sla.target_hours' => 4]);
        $this->now = Carbon::parse('2026-08-05 12:00:00');
    }

    private function ticket(array $attrs): Ticket
    {
        return Ticket::factory()->create($attrs);
    }

    public function test_target_hours_reads_config(): void
    {
        config(['sla.target_hours' => 7]);
        $this->assertSame(7, app(TicketSlaService::class)->targetHours());
    }

    public function test_for_ticket_closed_within_target(): void
    {
        $t = $this->ticket([
            'status' => 'closed',
            'created_at' => $this->now->copy()->subHours(2),
            'closed_at' => $this->now->copy()->subHour(),
        ]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertSame(3_600_000, $m['duration_ms']);
        $this->assertFalse($m['pending']);
        $this->assertFalse($m['breached']);
        $this->assertSame('within', $m['sla_status']);
        $this->assertTrue($m['is_closed']);
    }

    public function test_for_ticket_closed_breached(): void
    {
        $t = $this->ticket([
            'status' => 'closed',
            'created_at' => $this->now->copy()->subHours(12),
            'closed_at' => $this->now->copy(),
        ]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertTrue($m['breached']);
        $this->assertSame('breached', $m['sla_status']);
        $this->assertFalse($m['pending']);
    }

    public function test_for_ticket_open_and_breached_by_elapsed_time(): void
    {
        $t = $this->ticket([
            'status' => 'open',
            'created_at' => $this->now->copy()->subHours(5),
        ]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertSame(18_000_000, $m['duration_ms']);
        $this->assertTrue($m['pending']);
        $this->assertTrue($m['breached']);
        // breached takes precedence over pending in the label.
        $this->assertSame('breached', $m['sla_status']);
        $this->assertFalse($m['is_closed']);
    }

    public function test_closed_without_closed_at_has_null_duration_and_not_breached(): void
    {
        $t = $this->ticket([
            'status' => 'closed',
            'created_at' => $this->now->copy()->subDays(30),
            'closed_at' => null,
        ]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertNull($m['duration_ms']);
        $this->assertFalse($m['pending']);
        $this->assertFalse($m['breached']);
        $this->assertSame('within', $m['sla_status']);
        $this->assertTrue($m['is_closed']);
    }

    public function test_summary_aggregates_expected_counts(): void
    {
        $tickets = collect([
            // closed within (1h)
            $this->ticket([
                'status' => 'closed',
                'created_at' => $this->now->copy()->subHours(2),
                'closed_at' => $this->now->copy()->subHour(),
            ]),
            // closed breached (12h)
            $this->ticket([
                'status' => 'closed',
                'created_at' => $this->now->copy()->subHours(12),
                'closed_at' => $this->now->copy(),
            ]),
            // open breached (5h elapsed)
            $this->ticket([
                'status' => 'open',
                'created_at' => $this->now->copy()->subHours(5),
            ]),
            // open within (1h elapsed)
            $this->ticket([
                'status' => 'open',
                'created_at' => $this->now->copy()->subHour(),
            ]),
        ]);

        $s = $this->svc->summary($tickets, $this->now);

        $this->assertSame(4, $s['total']);
        $this->assertSame(2, $s['open']);
        $this->assertSame(2, $s['closed']);
        $this->assertSame(2, $s['resolved_count']);
        $this->assertSame(1, $s['within_sla']);
        $this->assertSame(2, $s['breached_sla']); // closed-breached + open-breached
        $this->assertEqualsWithDelta((3_600_000 + 43_200_000) / 2, $s['avg_ms'], 0.001);
        $this->assertSame(50, $s['sla_pct']); // round(1/2*100)
        $this->assertSame(4, $s['target_hours']);
    }

    /** Tiket ditutup 7 menit setelah dibuat; $attrs menimpa (mis. work_minutes). */
    private function closedAfterSevenMinutes(array $attrs = []): Ticket
    {
        return $this->ticket(array_merge([
            'status' => 'closed',
            'created_at' => $this->now->copy()->subMinutes(7),
            'closed_at' => $this->now->copy(),
        ], $attrs));
    }

    public function test_jam_pengerjaan_menggantikan_durasi_tiket_tertutup(): void
    {
        $manual = $this->svc->forTicket($this->closedAfterSevenMinutes(['work_minutes' => 300]), $this->now);

        $this->assertSame(18_000_000, $manual['duration_ms']);
        $this->assertTrue($manual['breached']);
        $this->assertFalse($manual['pending']);
        $this->assertSame('breached', $manual['sla_status']);
        $this->assertTrue($manual['duration_manual']);

        $biasa = $this->svc->forTicket($this->closedAfterSevenMinutes(), $this->now);

        $this->assertSame(420_000, $biasa['duration_ms']);
        $this->assertSame('within', $biasa['sla_status']);
        $this->assertFalse($biasa['duration_manual']);
    }

    public function test_jam_pengerjaan_tepat_di_target_tepat_waktu_satu_menit_lebih_lewat(): void
    {
        $tepat = $this->closedAfterSevenMinutes(['work_minutes' => 240]);
        $lewat = $this->closedAfterSevenMinutes(['work_minutes' => 241]);

        $this->assertSame(14_400_000, $this->svc->forTicket($tepat, $this->now)['duration_ms']);
        $this->assertSame('within', $this->svc->forTicket($tepat, $this->now)['sla_status']);
        $this->assertSame(14_460_000, $this->svc->forTicket($lewat, $this->now)['duration_ms']);
        $this->assertSame('breached', $this->svc->forTicket($lewat, $this->now)['sla_status']);

        $s = $this->svc->summary(collect([$tepat, $lewat]), $this->now);
        $this->assertSame(1, $s['within_sla']);
        $this->assertSame(1, $s['breached_sla']);
    }

    public function test_ringkasan_memakai_jam_pengerjaan(): void
    {
        $tickets = collect([
            $this->closedAfterSevenMinutes(['work_minutes' => 300]),
            $this->ticket([
                'status' => 'closed',
                'created_at' => $this->now->copy()->subHour(),
                'closed_at' => $this->now->copy(),
            ]),
        ]);

        $s = $this->svc->summary($tickets, $this->now);

        $this->assertSame(2, $s['resolved_count']);
        $this->assertSame(1, $s['within_sla']);
        $this->assertSame(1, $s['breached_sla']);
        $this->assertEqualsWithDelta((18_000_000 + 3_600_000) / 2, $s['avg_ms'], 0.001);
        $this->assertSame(50, $s['sla_pct']);
    }

    public function test_tiket_terbuka_mengabaikan_jam_pengerjaan(): void
    {
        $t = $this->ticket([
            'status' => 'open',
            'created_at' => $this->now->copy()->subHour(),
            'work_minutes' => 300,
        ]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertSame(3_600_000, $m['duration_ms']);
        $this->assertSame('pending', $m['sla_status']);
        $this->assertFalse($m['duration_manual']);

        $s = $this->svc->summary(collect([$t]), $this->now);
        $this->assertSame(0, $s['breached_sla']);
        $this->assertSame(0, $s['resolved_count']);
        $this->assertNull($s['avg_ms']);
    }

    public function test_tiket_internal_mengabaikan_jam_pengerjaan(): void
    {
        $t = $this->closedAfterSevenMinutes(['work_minutes' => 300, 'is_internal' => true]);

        $m = $this->svc->forTicket($t, $this->now);

        $this->assertSame(420_000, $m['duration_ms']);
        $this->assertSame('within', $m['sla_status']);
        $this->assertFalse($m['duration_manual']);
        $this->assertEqualsWithDelta(420_000, $this->svc->summary(collect([$t]), $this->now)['avg_ms'], 0.001);
    }
}
