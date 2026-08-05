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
}
