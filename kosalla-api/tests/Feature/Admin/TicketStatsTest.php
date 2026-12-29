<?php

namespace Tests\Feature\Admin;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Statistik tiket di dashboard Admin (fitur 19 fase 2). Hari dihitung WIB. */
class TicketStatsTest extends ApiTestCase
{
    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        // Selasa 1 Des 2026 10.40 WIB (test-now UTC; lihat gotcha zona di ledger).
        Carbon::setTestNow(Carbon::parse('2026-12-01 10:40', 'Asia/Jakarta')->utc());

        $a = Organization::factory()->create(['name' => 'PT Arta Finance']);
        $b = Organization::factory()->create(['name' => 'PT Sinar Logistik']);
        $pg = MasterProduct::factory()->create(['name' => 'PostgreSQL']);
        $ora = MasterProduct::factory()->create(['name' => 'Oracle Database']);
        $pgA = InventoryItem::factory()->create(['organization_id' => $a->id, 'master_product_id' => $pg->id]);
        $oraB = InventoryItem::factory()->create(['organization_id' => $b->id, 'master_product_id' => $ora->id]);

        $this->t($a, $pgA, '2026-11-25 09:00', '2026-11-26 09:00');   // 24 jam
        $this->t($a, $pgA, '2026-11-30 09:00', null);
        $this->t($a, null, '2026-11-30 10:00', '2026-12-01 08:00');   // 22 jam
        $this->t($b, $oraB, '2026-11-15 09:00', null);
        $this->t($a, $pgA, '2026-09-01 09:00', '2026-09-02 09:00');   // di luar 30 hari

        $this->s = compact('a', 'b', 'pg', 'ora');
        $this->actingAsRole('superadmin');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function t(Organization $org, ?InventoryItem $item, string $created, ?string $closed): void
    {
        $t = Ticket::factory()->create([
            'organization_id' => $org->id, 'inventory_item_id' => $item?->id,
            'status' => $closed ? 'closed' : 'open',
            'closed_at' => $closed ? Carbon::parse($closed, 'Asia/Jakarta')->utc() : null,
        ]);
        $t->forceFill(['created_at' => Carbon::parse($created, 'Asia/Jakarta')->utc()])->save();
    }

    private function stats(array $q = [])
    {
        return $this->getJson('/api/admin/ticket-stats?' . http_build_query($q))->assertOk();
    }

    public function test_thirty_days_all_organisations(): void
    {
        $res = $this->stats();

        $this->assertSame('d', $res->json('granularity'));
        $this->assertSame('2026-11-02', $res->json('from'));
        $this->assertSame('2026-12-01', $res->json('to'));
        $this->assertCount(30, $res->json('buckets'));
        $this->assertEquals(['in' => 4, 'out' => 2, 'open_now' => 2, 'avg_resolution_hours' => 23.0], $res->json('summary'));

        $byDay = collect($res->json('buckets'))->keyBy('start');
        $this->assertSame([2, 0], [$byDay['2026-11-30']['in'], $byDay['2026-11-30']['out']]);
        $this->assertSame([0, 1], [$byDay['2026-12-01']['in'], $byDay['2026-12-01']['out']]);
        $this->assertSame('1 Des', $byDay['2026-12-01']['label']);

        $this->assertSame(
            [['PostgreSQL', 2, 1], ['Oracle Database', 1, 1], ['Tanpa produk', 1, 0]],
            array_map(fn ($p) => [$p['name'], $p['in'], $p['open']], $res->json('products'))
        );
        $this->assertNull($res->json('products.2.id'));
    }

    public function test_organisation_and_product_filters(): void
    {
        $a = $this->s['a'];
        $this->assertEquals(['in' => 3, 'out' => 2, 'open_now' => 1, 'avg_resolution_hours' => 23.0], $this->stats(['organization_id' => $a->id])->json('summary'));

        $pg = $this->stats(['product_id' => $this->s['pg']->id]);
        $this->assertEquals(['in' => 2, 'out' => 1, 'open_now' => 1, 'avg_resolution_hours' => 24.0], $pg->json('summary'));
        // Daftar produk tidak ikut filter produk.
        $this->assertCount(3, $pg->json('products'));

        $none = $this->stats(['product_id' => 0]);
        $this->assertEquals(['in' => 1, 'out' => 1, 'open_now' => 0, 'avg_resolution_hours' => 22.0], $none->json('summary'));
    }

    public function test_twelve_full_months_and_six_months(): void
    {
        $m12 = $this->stats(['range' => 'm12']);
        $this->assertSame('m', $m12->json('granularity'));
        $this->assertSame(['2025-12-01', '2026-11-30'], [$m12->json('from'), $m12->json('to')]);
        $this->assertCount(12, $m12->json('buckets'));
        $sep = collect($m12->json('buckets'))->firstWhere('start', '2026-09-01');
        $this->assertSame(['Sep 2026', 1, 1, false], [$sep['label'], $sep['in'], $sep['out'], $sep['partial']]);
        // 1 Des belum termasuk (12 bulan penuh terakhir): selesai 2 Sep + 26 Nov.
        $this->assertSame([5, 2], [$m12->json('summary.in'), $m12->json('summary.out')]);

        $m6 = $this->stats(['range' => 'm6']);
        $this->assertSame('w', $m6->json('granularity'));
        $this->assertCount(26, $m6->json('buckets'));
        $this->assertSame('2026-12-01', $m6->json('buckets.25.end'));
    }

    public function test_all_range_starts_at_the_first_ticket_month(): void
    {
        $all = $this->stats(['range' => 'all']);

        $this->assertSame('m', $all->json('granularity'));
        $this->assertSame('2026-09-01', $all->json('from'));
        $this->assertSame(['Sep 2026', 'Okt 2026', 'Nov 2026', 'Des 2026'], array_column($all->json('buckets'), 'label'));
        $this->assertTrue($all->json('buckets.3.partial'));
        $this->assertSame(5, $all->json('summary.in'));
    }

    public function test_custom_range_picks_granularity_and_validates(): void
    {
        $d = $this->stats(['range' => 'custom', 'from' => '2026-11-25', 'to' => '2026-11-30']);
        $this->assertSame(['d', 6, 3], [$d->json('granularity'), count($d->json('buckets')), $d->json('summary.in')]);

        $w = $this->stats(['range' => 'custom', 'from' => '2026-09-01', 'to' => '2026-10-30']);
        $this->assertSame('w', $w->json('granularity'));

        $m = $this->stats(['range' => 'custom', 'from' => '2026-01-01', 'to' => '2026-11-30']);
        $this->assertSame('m', $m->json('granularity'));

        $this->getJson('/api/admin/ticket-stats?range=custom&from=2026-11-30&to=2026-11-25')->assertStatus(422)
            ->assertJsonPath('message', 'Tanggal akhir tidak boleh sebelum tanggal awal.');
        $this->getJson('/api/admin/ticket-stats?range=custom&from=2026-11-30&to=2026-12-05')->assertStatus(422)
            ->assertJsonPath('message', 'Tanggal akhir tidak boleh melewati hari ini.');
    }

    public function test_only_superadmin(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->getJson('/api/admin/ticket-stats')->assertForbidden();
    }
}
