<?php

namespace Tests\Unit;

use App\Models\SlaSetting;
use App\Services\Sla\SlaTurnService;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\TestCase;

/** SLA dua arah (fitur 18): pembagian giliran dan penilaiannya. */
class SlaTurnServiceTest extends TestCase
{
    private function wib(string $s): Carbon
    {
        return Carbon::parse($s, 'Asia/Jakarta')->utc();
    }

    private function settings(bool $business = true): SlaSetting
    {
        return new SlaSetting([
            'viriya_value' => 4, 'viriya_unit' => 'jam',
            'customer_value' => 3, 'customer_unit' => 'hari',
            'business_hours' => $business,
        ]);
    }

    /** Tiket contoh di mockup (Senin 23 Nov – Selasa 1 Des 2026). */
    private function mockupMessages(): array
    {
        return [
            ['at' => $this->wib('2026-11-23 09:25'), 'side' => 'staff', 'hold' => true],   // "kami cek dulu"
            ['at' => $this->wib('2026-11-23 11:00'), 'side' => 'internal', 'hold' => false],
            ['at' => $this->wib('2026-11-23 13:40'), 'side' => 'staff', 'hold' => false],
            ['at' => $this->wib('2026-11-24 10:02'), 'side' => 'customer', 'hold' => false],
            ['at' => $this->wib('2026-11-24 10:05'), 'side' => 'staff', 'hold' => false],
            ['at' => $this->wib('2026-12-01 09:45'), 'side' => 'customer', 'hold' => false],
        ];
    }

    public function test_mockup_ticket_in_business_hours(): void
    {
        $turns = (new SlaTurnService)->turns(
            $this->wib('2026-11-23 09:10'), null, $this->mockupMessages(), $this->settings(), $this->wib('2026-12-01 10:40')
        );

        $this->assertSame(
            [
                ['viriya', 15, 'on_time'],
                ['work', 255, 'not_scored'],
                ['customer', 322, 'on_time'],   // 13.40–17.00 + 08.00–10.02
                ['viriya', 3, 'on_time'],
                ['customer', 2680, 'late'],     // lewat akhir pekan, > 27 jam kerja
                ['viriya', 55, 'pending'],      // masih berjalan, belum lewat 4 jam
            ],
            array_map(fn ($t) => [$t['side'], $t['minutes'], $t['status']], $turns)
        );
        $this->assertTrue(end($turns)['running']);
        $this->assertSame(240, $turns[0]['target_minutes']);
        $this->assertSame(27 * 60, $turns[2]['target_minutes']);
        $this->assertNull($turns[1]['target_minutes']);
    }

    public function test_twenty_four_hour_mode_counts_nights_and_weekends(): void
    {
        $turns = (new SlaTurnService)->turns(
            $this->wib('2026-11-27 16:00'), null,
            [['at' => $this->wib('2026-11-30 09:00'), 'side' => 'staff', 'hold' => false]],
            $this->settings(false), $this->wib('2026-11-30 10:00')
        );

        $this->assertSame(['viriya', 65 * 60, 'late'], [$turns[0]['side'], $turns[0]['minutes'], $turns[0]['status']]);
        $this->assertSame(['customer', 60, 'pending'], [$turns[1]['side'], $turns[1]['minutes'], $turns[1]['status']]);
        $this->assertSame(72 * 60, $turns[1]['target_minutes']);
    }

    public function test_business_mode_skips_the_weekend(): void
    {
        $turns = (new SlaTurnService)->turns(
            $this->wib('2026-11-27 16:00'), null,
            [['at' => $this->wib('2026-11-30 09:00'), 'side' => 'staff', 'hold' => false]],
            $this->settings(), $this->wib('2026-11-30 09:00')
        );

        // Jumat 16.00–17.00 + Senin 08.00–09.00 = 120 menit.
        $this->assertSame(['viriya', 120, 'on_time'], [$turns[0]['side'], $turns[0]['minutes'], $turns[0]['status']]);
    }

    public function test_running_turn_past_target_counts_as_late(): void
    {
        $turns = (new SlaTurnService)->turns(
            $this->wib('2026-11-30 08:00'), null, [], $this->settings(), $this->wib('2026-11-30 13:00')
        );

        $this->assertSame(['viriya', 300, 'late'], [$turns[0]['side'], $turns[0]['minutes'], $turns[0]['status']]);
        $this->assertTrue($turns[0]['running']);
    }

    public function test_closing_ends_the_turn_customer_wait_is_not_scored(): void
    {
        $svc = new SlaTurnService;
        $created = $this->wib('2026-11-30 08:00');

        $waitCust = $svc->turns($created, $this->wib('2026-12-04 16:00'),
            [['at' => $this->wib('2026-11-30 09:00'), 'side' => 'staff', 'hold' => false]], $this->settings(), $this->wib('2026-12-08 10:00'));
        $this->assertSame([['viriya', 'on_time', false], ['customer', 'not_scored', false]],
            array_map(fn ($t) => [$t['side'], $t['status'], $t['running']], $waitCust));

        $closedByViriya = $svc->turns($created, $this->wib('2026-11-30 13:30'), [], $this->settings(), $this->wib('2026-12-08 10:00'));
        $this->assertSame([['viriya', 330, 'late', false]],
            array_map(fn ($t) => [$t['side'], $t['minutes'], $t['status'], $t['running']], $closedByViriya));
    }

    public function test_extra_messages_from_the_waiting_side_change_nothing(): void
    {
        $turns = (new SlaTurnService)->turns($this->wib('2026-11-30 08:00'), null, [
            ['at' => $this->wib('2026-11-30 08:30'), 'side' => 'customer', 'hold' => false], // customer menambah info
            ['at' => $this->wib('2026-11-30 09:00'), 'side' => 'staff', 'hold' => false],
            ['at' => $this->wib('2026-11-30 09:10'), 'side' => 'staff', 'hold' => false],    // staf menambah info
            ['at' => $this->wib('2026-11-30 10:00'), 'side' => 'customer', 'hold' => false],
        ], $this->settings(), $this->wib('2026-11-30 10:30'));

        $this->assertSame([['viriya', 60], ['customer', 60], ['viriya', 30]],
            array_map(fn ($t) => [$t['side'], $t['minutes']], $turns));
    }

    /** Jam kerja diatur Admin: hari, jam mulai/selesai, dan tanggal libur. */
    private function custom(array $attrs): SlaSetting
    {
        return new SlaSetting($attrs + [
            'viriya_value' => 4, 'viriya_unit' => 'jam',
            'customer_value' => 1, 'customer_unit' => 'hari',
            'business_hours' => true,
        ]);
    }

    public function test_default_work_hours_are_monday_to_friday_eight_to_five(): void
    {
        $set = $this->settings();
        $this->assertSame([1, 2, 3, 4, 5], $set->workDays());
        $this->assertSame('08:00', $set->work_start);
        $this->assertSame('17:00', $set->work_end);
        $this->assertSame(9 * 60, $set->minutesPerDay());
    }

    public function test_saturday_counts_when_it_is_a_work_day(): void
    {
        $svc = new SlaTurnService;
        // Jumat 4 Des 16.00 → Senin 7 Des 09.00.
        $a = $this->wib('2026-12-04 16:00');
        $b = $this->wib('2026-12-07 09:00');
        $this->assertSame(120, $svc->minutes($a, $b, $this->settings()));
        $this->assertSame(120 + 9 * 60, $svc->minutes($a, $b, $this->custom(['work_days' => [1, 2, 3, 4, 5, 6]])));
    }

    public function test_custom_hours_change_the_window_and_the_length_of_a_day(): void
    {
        $set = $this->custom(['work_start' => '09:00', 'work_end' => '15:30']);
        // Rabu 9 Des 08.00 → 16.00 hanya dihitung 09.00–15.30.
        $this->assertSame(390, (new SlaTurnService)->minutes($this->wib('2026-12-09 08:00'), $this->wib('2026-12-09 16:00'), $set));
        $this->assertSame(390, $set->minutesPerDay());
        $this->assertSame(390, $set->targetMinutes('customer'));   // 1 hari kerja
        $this->assertSame(240, $set->targetMinutes('viriya'));     // 4 jam tetap 4 jam
    }

    public function test_holidays_are_skipped_like_sundays(): void
    {
        // Kamis 24 Des 15.00 → Senin 28 Des 10.00; 25 Des libur.
        $a = $this->wib('2026-12-24 15:00');
        $b = $this->wib('2026-12-28 10:00');
        $svc = new SlaTurnService;
        $this->assertSame(120 + 9 * 60 + 120, $svc->minutes($a, $b, $this->settings()));
        $this->assertSame(120 + 120, $svc->minutes($a, $b, $this->custom(['holidays' => ['2026-12-25']])));
    }

    public function test_twenty_four_hour_mode_ignores_work_hours(): void
    {
        $set = $this->custom(['business_hours' => false, 'work_days' => [1], 'holidays' => ['2026-12-25']]);
        $this->assertSame(24 * 60, (new SlaTurnService)->minutes($this->wib('2026-12-24 10:00'), $this->wib('2026-12-25 10:00'), $set));
        $this->assertSame(24 * 60, $set->targetMinutes('customer'));
    }
}
