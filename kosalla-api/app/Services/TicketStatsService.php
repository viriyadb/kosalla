<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Statistik tiket di dashboard Admin (fitur 19 fase 2): tiket masuk vs selesai
 * per hari/minggu/bulan, plus tiket per produk. Hari dihitung WIB.
 */
class TicketStatsService
{
    public const TZ = 'Asia/Jakarta';
    private const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    /**
     * @param  string  $range  d30 | m6 | m12 | all | custom
     * @param  ?int  $productId  null = semua produk, 0 = Tanpa produk
     */
    public function build(?int $organizationId, string $range, ?string $from, ?string $to, ?int $productId): array
    {
        $today = CarbonImmutable::now(self::TZ)->startOfDay();
        [$start, $end, $g] = $this->span($range, $from, $to, $today, $organizationId);

        $buckets = $this->buckets($start, $end, $g);
        $startUtc = $start->utc();
        $endUtc = $end->addDay()->utc(); // eksklusif

        $scope = DB::table('tickets as t')
            ->leftJoin('inventory_items as ii', 'ii.id', '=', 't.inventory_item_id')
            ->when($organizationId, fn ($q) => $q->where('t.organization_id', $organizationId));
        $withProduct = fn ($q) => $productId === null ? $q
            : ($productId === 0 ? $q->whereNull('ii.master_product_id') : $q->where('ii.master_product_id', $productId));

        $created = $withProduct(clone $scope)
            ->where('t.created_at', '>=', $startUtc)->where('t.created_at', '<', $endUtc)
            ->pluck('t.created_at');
        $closed = $withProduct(clone $scope)
            ->whereNotNull('t.closed_at')
            ->where('t.closed_at', '>=', $startUtc)->where('t.closed_at', '<', $endUtc)
            ->get(['t.created_at', 't.closed_at']);

        foreach ($created as $at) {
            $this->countInto($buckets, $at, 'in');
        }
        foreach ($closed as $row) {
            $this->countInto($buckets, $row->closed_at, 'out');
        }

        $hours = $closed->map(fn ($r) => (CarbonImmutable::parse($r->closed_at)->getTimestamp() - CarbonImmutable::parse($r->created_at)->getTimestamp()) / 3600);

        $openNow = $withProduct(clone $scope)
            ->whereNull('t.closed_at')
            ->whereNotIn(DB::raw('LOWER(t.status)'), ['closed', 'close'])
            ->count();

        return [
            'granularity' => $g,
            'from'        => $start->toDateString(),
            'to'          => $end->toDateString(),
            'buckets'     => array_map(fn ($b) => array_diff_key($b, ['_from' => 1, '_to' => 1]), $buckets),
            'summary'     => [
                'in'                   => $created->count(),
                'out'                  => $closed->count(),
                'open_now'             => $openNow,
                'avg_resolution_hours' => $hours->isEmpty() ? null : round($hours->avg(), 1),
            ],
            // Tiket per produk: tiket masuk di rentang, tidak ikut filter produk.
            'products'    => $this->products(clone $scope, $startUtc, $endUtc),
        ];
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable, 2: string} awal & akhir (inklusif, WIB) + satuan */
    private function span(string $range, ?string $from, ?string $to, CarbonImmutable $today, ?int $orgId): array
    {
        switch ($range) {
            case 'm6':
                return [$today->subDays(181), $today, 'w'];
            case 'm12':
                $first = $today->startOfMonth()->subMonths(12);

                return [$first, $today->startOfMonth()->subDay(), 'm'];
            case 'all':
                // Query mentah tidak terkena scope Eloquent: kecualikan tiket internal manual.
                $min = DB::table('tickets')->where('is_internal', false)
                    ->when($orgId, fn ($q) => $q->where('organization_id', $orgId))->min('created_at');
                $start = $min ? CarbonImmutable::parse($min, 'UTC')->setTimezone(self::TZ)->startOfMonth()->startOfDay() : $today->startOfMonth();

                return [$start, $today, 'm'];
            case 'custom':
                if (!$from || !$to) {
                    abort(response()->json(['message' => 'Tanggal awal dan akhir wajib diisi.'], 422));
                }
                $a = CarbonImmutable::parse($from, self::TZ)->startOfDay();
                $b = CarbonImmutable::parse($to, self::TZ)->startOfDay();
                if ($b->lessThan($a)) {
                    abort(response()->json(['message' => 'Tanggal akhir tidak boleh sebelum tanggal awal.'], 422));
                }
                if ($b->greaterThan($today)) {
                    abort(response()->json(['message' => 'Tanggal akhir tidak boleh melewati hari ini.'], 422));
                }
                $days = $a->diffInDays($b) + 1;

                return [$a, $b, $days <= 45 ? 'd' : ($days <= 190 ? 'w' : 'm')];
            default: // d30
                return [$today->subDays(29), $today, 'd'];
        }
    }

    private function buckets(CarbonImmutable $start, CarbonImmutable $end, string $g): array
    {
        $out = [];
        $multiYear = $start->year !== $end->year;

        if ($g === 'd') {
            for ($d = $start; $d->lessThanOrEqualTo($end); $d = $d->addDay()) {
                $out[] = $this->bucket($d, $d, false, $d->day . ' ' . self::MONTHS[$d->month - 1]);
            }
        } elseif ($g === 'w') {
            // Minggu dihitung mundur dari hari terakhir; minggu pertama bisa sebagian.
            for ($e = $end; $e->greaterThanOrEqualTo($start); $e = $e->subDays(7)) {
                $s = $e->subDays(6)->max($start);
                array_unshift($out, $this->bucket($s, $e, $s->diffInDays($e) < 6, $s->day . ' ' . self::MONTHS[$s->month - 1]));
            }
        } else {
            for ($m = $start->startOfMonth(); $m->lessThanOrEqualTo($end); $m = $m->addMonth()) {
                $s = $m->max($start);
                $e = $m->endOfMonth()->startOfDay()->min($end);
                $partial = !$s->equalTo($m) || !$e->equalTo($m->endOfMonth()->startOfDay());
                $label = self::MONTHS[$m->month - 1] . ' ' . $m->year;
                $out[] = $this->bucket($s, $e, $partial, $label);
            }
        }

        return $out;
    }

    private function bucket(CarbonImmutable $s, CarbonImmutable $e, bool $partial, string $label): array
    {
        return [
            'start'   => $s->toDateString(),
            'end'     => $e->toDateString(),
            'label'   => $label,
            'partial' => $partial,
            'in'      => 0,
            'out'     => 0,
            '_from'   => $s->getTimestamp(),
            '_to'     => $e->addDay()->getTimestamp(),
        ];
    }

    private function countInto(array &$buckets, $at, string $key): void
    {
        $ts = CarbonImmutable::parse($at, 'UTC')->getTimestamp();
        foreach ($buckets as &$b) {
            if ($ts >= $b['_from'] && $ts < $b['_to']) {
                $b[$key]++;

                return;
            }
        }
    }

    private function products($scope, CarbonImmutable $startUtc, CarbonImmutable $endUtc): array
    {
        $rows = $scope
            ->leftJoin('master_products as mp', 'mp.id', '=', 'ii.master_product_id')
            ->where('t.created_at', '>=', $startUtc)->where('t.created_at', '<', $endUtc)
            ->groupBy('ii.master_product_id', 'mp.name')
            ->selectRaw("ii.master_product_id as id, mp.name as name, COUNT(*) as n,
                SUM(CASE WHEN t.closed_at IS NULL AND LOWER(t.status) NOT IN ('closed','close') THEN 1 ELSE 0 END) as open_n")
            ->get();

        return $rows
            ->map(fn ($r) => [
                'id'   => $r->id === null ? null : (int) $r->id,
                'name' => $r->id === null ? 'Tanpa produk' : ($r->name ?? "Produk #{$r->id}"),
                'in'   => (int) $r->n,
                'open' => (int) $r->open_n,
            ])
            ->sort(fn ($a, $b) => [$a['id'] === null, -$a['in'], $a['name']] <=> [$b['id'] === null, -$b['in'], $b['name']])
            ->values()
            ->all();
    }
}
