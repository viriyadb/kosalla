<?php

namespace Tests\Feature\Portal;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Filter tahun di daftar tiket portal (SPEC 2026-12-28 §5.1), batas tahun menurut waktu Jakarta. */
class TicketYearFilterTest extends ApiTestCase
{
    use PenugasanFixtures;

    private Organization $org;

    private User $cust;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2027-01-05 03:00:00', 'UTC'));
        [$this->org, $location] = $this->orgWithContract();
        $this->cust = $this->customer($this->org, $location);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function ticketAt(string $utc, array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'organization_id' => $this->org->id,
            'created_by' => $this->cust->id,
            'status' => 'open',
            'created_at' => Carbon::parse($utc, 'UTC'),
        ], $attrs));
    }

    private function listing(string $query = ''): array
    {
        return $this->getJson('/api/portal/tickets' . $query)->assertOk()->json();
    }

    private function ids(string $query = ''): array
    {
        return collect($this->listing($query)['data'])->pluck('id')->sort()->values()->all();
    }

    public function test_menyaring_menurut_tahun_waktu_jakarta(): void
    {
        $a = $this->ticketAt('2026-12-31 16:30:00'); // 23.30 WIB, 31 Des 2026
        $b = $this->ticketAt('2026-12-31 17:10:00'); // 00.10 WIB, 1 Jan 2027
        Sanctum::actingAs($this->cust);

        $this->assertSame([$a->id], $this->ids('?year=2026'));
        $this->assertSame([$b->id], $this->ids('?year=2027'));
        $this->assertSame([$a->id, $b->id], $this->ids());
    }

    public function test_tepat_tengah_malam_wib_masuk_tahun_baru(): void
    {
        $t = $this->ticketAt('2026-12-31 17:00:00'); // 00.00 WIB, 1 Jan 2027
        Sanctum::actingAs($this->cust);

        $this->assertSame([], $this->ids('?year=2026'));
        $this->assertSame([$t->id], $this->ids('?year=2027'));
    }

    public function test_daftar_tahun_dari_tiket_tertua_sampai_tahun_berjalan(): void
    {
        $this->ticketAt('2025-06-10 03:00:00');
        $this->ticketAt('2026-06-10 03:00:00');
        Sanctum::actingAs($this->cust);

        foreach (['', '?year=2026', '?status=closed', '?q=tidak-ada-yang-cocok', '?stage=selesai'] as $query) {
            $this->assertSame([2027, 2026, 2025], $this->listing($query)['years'], "query: {$query}");
        }
    }

    public function test_tahun_tiket_tertua_dihitung_menurut_wib(): void
    {
        $this->ticketAt('2025-12-31 17:10:00'); // 00.10 WIB, 1 Jan 2026
        Sanctum::actingAs($this->cust);

        $this->assertSame([2027, 2026], $this->listing()['years']);
    }

    public function test_tanpa_tiket_hanya_tahun_berjalan(): void
    {
        Sanctum::actingAs($this->cust);

        $this->assertSame([2027], $this->listing()['years']);
    }

    public function test_hitungan_tahap_mengikuti_tahun(): void
    {
        $this->ticketAt('2026-03-01 03:00:00');
        $this->ticketAt('2026-04-01 03:00:00', ['status' => 'closed']);
        $this->ticketAt('2027-01-02 03:00:00');
        Sanctum::actingAs($this->cust);

        $this->assertSame(['berjalan' => 1, 'selesai' => 1, 'semua' => 2], $this->listing('?year=2026')['stage_counts']);
        $this->assertSame(3, $this->listing()['stage_counts']['semua']);
    }

    public function test_tahun_tidak_sah_ditolak(): void
    {
        Sanctum::actingAs($this->cust);

        foreach (['year=abc', 'year=1999', 'year=2101', 'year=2026.5', 'year[]=2026'] as $query) {
            $this->getJson('/api/portal/tickets?' . $query)
                ->assertStatus(422)
                ->assertJsonPath('message', 'Tahun tidak dikenali.');
        }
        $this->listing('?year=2000');
        $this->listing('?year=2100');
    }

    public function test_staf_hanya_melihat_tahun_dari_organisasi_yang_dipegangnya(): void
    {
        $viriya = Organization::factory()->create();
        $staff = $this->member($this->division($this->org), 'engineer-staff', ['organization_id' => $viriya->id]);
        $this->ticketAt('2026-06-10 03:00:00');
        $other = Organization::factory()->create();
        $this->ticketAt('2024-06-10 03:00:00', ['organization_id' => $other->id]);
        Sanctum::actingAs($staff);

        $this->assertSame([2027, 2026], $this->listing()['years']);
    }

    public function test_menyaring_menurut_hari_terakhir(): void
    {
        $baru = $this->ticketAt('2027-01-01 03:00:00');  // 4 hari lalu
        $lama = $this->ticketAt('2026-12-10 03:00:00');  // 26 hari lalu
        $this->ticketAt('2026-05-01 03:00:00');
        Sanctum::actingAs($this->cust);

        $this->assertSame([$baru->id], $this->ids('?days=7'));
        $this->assertSame([$baru->id, $lama->id], $this->ids('?days=30'));
        $this->assertSame(2, $this->listing('?days=30')['stage_counts']['semua']);
    }

    public function test_hari_tidak_masuk_akal_ditolak(): void
    {
        Sanctum::actingAs($this->cust);

        foreach (['0', '-3', 'abc', '400'] as $days) {
            $this->getJson('/api/portal/tickets?days=' . $days)->assertStatus(422)->assertJsonPath('message', 'Rentang hari tidak dikenali.');
        }
    }
}
