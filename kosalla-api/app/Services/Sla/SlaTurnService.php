<?php

namespace App\Services\Sla;

use App\Models\SlaSetting;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * SLA dua arah (fitur 18 fase 2): jam tiket dibagi per giliran.
 *
 * - viriya   : menunggu balasan Viriya (mulai saat tiket dibuat / customer membalas)
 * - customer : menunggu balasan customer (mulai saat Viriya membalas)
 * - work     : Viriya membalas "masih kami kerjakan" (sla_hold), tidak dinilai
 *
 * Catatan internal diabaikan. Tiket ditutup mengakhiri giliran berjalan; giliran
 * customer yang berakhir karena ditutup tidak dinilai. Lihat SPEC tahap 3 G3.
 */
class SlaTurnService
{
    /**
     * @param  iterable<array{at: CarbonInterface, side: string, hold?: bool}>  $messages
     *         side: 'customer' | 'staff' | 'internal' (diabaikan); urut waktu tidak wajib.
     * @return array<int, array{side:string,start:string,end:?string,running:bool,minutes:int,target_minutes:?int,status:string}>
     */
    public function turns(CarbonInterface $createdAt, ?CarbonInterface $closedAt, iterable $messages, SlaSetting $set, CarbonInterface $now): array
    {
        $msgs = collect($messages)
            ->filter(fn ($m) => in_array($m['side'], ['customer', 'staff'], true))
            ->filter(fn ($m) => $closedAt === null || $m['at'] <= $closedAt)
            ->sortBy(fn ($m) => $m['at']->getTimestamp())
            ->values();

        $out = [];
        $turn = 'viriya';
        $start = Carbon::instance($createdAt);

        $close = function (CarbonInterface $end, bool $running = false, bool $byClosing = false) use (&$out, &$turn, &$start, $set) {
            $out[] = $this->assess($turn, $start, Carbon::instance($end), $running, $byClosing, $set);
            $start = Carbon::instance($end);
        };

        foreach ($msgs as $m) {
            if ($m['side'] === 'customer') {
                if ($turn !== 'viriya') {
                    $close($m['at']);
                    $turn = 'viriya';
                }
                continue;
            }

            $hold = (bool) ($m['hold'] ?? false);
            if ($turn === 'viriya' || ($turn === 'work' && !$hold)) {
                $close($m['at']);
                $turn = $hold ? 'work' : 'customer';
            }
        }

        if ($closedAt !== null) {
            $close($closedAt, false, true);
        } else {
            $close($now, true);
        }

        return $out;
    }

    private function assess(string $side, Carbon $start, Carbon $end, bool $running, bool $byClosing, SlaSetting $set): array
    {
        $minutes = $this->minutes($start, $end, $set->business_hours);
        $target = $side === 'work' ? null : $set->targetMinutes($side);

        if ($target === null || ($side === 'customer' && $byClosing)) {
            $status = 'not_scored';
        } elseif ($minutes > $target) {
            $status = 'late';
        } elseif ($running) {
            $status = 'pending';
        } else {
            $status = 'on_time';
        }

        return [
            'side'           => $side,
            'start'          => $start->toISOString(),
            'end'            => $running ? null : $end->toISOString(),
            'running'        => $running,
            'minutes'        => $minutes,
            'target_minutes' => $target,
            'status'         => $status,
        ];
    }

    /** Lama dalam menit; mode jam kerja hanya menghitung Senin–Jumat 08.00–17.00 WIB. */
    public function minutes(CarbonInterface $a, CarbonInterface $b, bool $business): int
    {
        if ($b <= $a) {
            return 0;
        }
        if (!$business) {
            return intdiv($b->getTimestamp() - $a->getTimestamp(), 60);
        }

        $tz = SlaSetting::TIMEZONE;
        $from = Carbon::instance($a)->setTimezone($tz);
        $to = Carbon::instance($b)->setTimezone($tz);
        $seconds = 0;

        for ($day = $from->copy()->startOfDay(); $day < $to; $day->addDay()) {
            if ($day->isWeekend()) {
                continue;
            }
            $open = $day->copy()->setTime(SlaSetting::WORK_START, 0);
            $shut = $day->copy()->setTime(SlaSetting::WORK_END, 0);
            $lo = $from->greaterThan($open) ? $from : $open;
            $hi = $to->lessThan($shut) ? $to : $shut;
            if ($hi > $lo) {
                $seconds += $hi->getTimestamp() - $lo->getTimestamp();
            }
        }

        return intdiv($seconds, 60);
    }
}
