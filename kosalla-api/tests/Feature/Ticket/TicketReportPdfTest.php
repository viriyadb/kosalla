<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\View;
use Tests\Feature\ApiTestCase;

/**
 * GET /api/tickets/report-pdf — PDF report daftar tiket satu organisasi (fitur 6).
 */
class TicketReportPdfTest extends ApiTestCase
{
    private \ArrayObject $captured;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Carbon::setTestNow(Carbon::parse('2026-12-07 03:40:00', 'UTC')); // 10.40 WIB

        $this->captured = new \ArrayObject();
        $box = $this->captured;
        View::composer('pdf.ticket-report', function ($view) use ($box) {
            $box['data'] = $view->getData();
        });
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function html(): string
    {
        $this->assertArrayHasKey('data', $this->captured, 'View PDF tidak dirender.');
        $data = $this->captured['data'];
        unset($data['__env'], $data['app']);

        return view('pdf.ticket-report', $data)->render();
    }

    private function org(string $name = 'PT Sinar Logistik'): Organization
    {
        return Organization::factory()->create(['name' => $name]);
    }

    private function ticket(Organization $org, string $createdUtc, array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
            'created_at' => Carbon::parse($createdUtc, 'UTC'),
            'status' => 'open',
            'priority' => 'normal',
        ], $attrs));
    }

    private function url(array $q): string
    {
        return '/api/tickets/report-pdf?' . http_build_query($q);
    }

    private function staffInTeamAttachedTo(Organization $org, array $attrs = []): User
    {
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);
        $staff = $this->userWithRole('viriyastaff', $attrs);
        $team->users()->attach($staff->id, ['role' => 'engineer-staff', 'is_active' => true]);

        return $staff;
    }

    /** Insert massal $n tiket (cepat, tanpa factory per baris). */
    private function bulkTickets(Organization $org, int $n): void
    {
        $creator = User::factory()->create();
        $rows = [];
        for ($i = 1; $i <= $n; $i++) {
            $rows[] = [
                'organization_id' => $org->id,
                'created_by' => $creator->id,
                'ticket_number' => sprintf('BULK-%d-%05d', $org->id, $i),
                'subject' => "Tiket massal {$i}",
                'status' => 'open',
                'priority' => 'normal',
                'created_at' => '2026-11-10 03:00:00',
                'updated_at' => '2026-11-10 03:00:00',
            ];
        }
        foreach (array_chunk($rows, 250) as $chunk) {
            DB::table('tickets')->insert($chunk);
        }
    }

    // ------------------------------------------------------------------
    // Akses & validasi
    // ------------------------------------------------------------------

    public function test_guest_is_rejected(): void
    {
        $org = $this->org();
        $this->getJson($this->url(['organization_id' => $org->id]))->assertStatus(401);
    }

    public function test_customer_is_rejected_even_for_own_organization(): void
    {
        $org = $this->org();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson($this->url(['organization_id' => $org->id]))->assertStatus(403);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_validation_errors_are_indonesian(): void
    {
        $org = $this->org();
        $this->actingAsRole('superadmin');

        $this->getJson('/api/tickets/report-pdf')
            ->assertStatus(422)
            ->assertJsonPath('errors.organization_id.0', 'Organisasi wajib dipilih.');

        $this->getJson($this->url(['organization_id' => $org->id, 'from' => '07-12-2026']))
            ->assertStatus(422)
            ->assertJsonPath('errors.from.0', 'Tanggal "Dari" tidak valid.');

        $this->getJson($this->url(['organization_id' => $org->id, 'from' => '2026-11-30', 'to' => '2026-11-01']))
            ->assertStatus(422)
            ->assertJsonPath('errors.to.0', 'Tanggal "Dari" tidak boleh setelah "Sampai".');

        $this->getJson($this->url(['organization_id' => $org->id, 'status' => 'hapus']))
            ->assertStatus(422)
            ->assertJsonPath('errors.status.0', 'Status tidak valid.');
    }

    public function test_unknown_organization_returns_404(): void
    {
        $this->actingAsRole('superadmin');

        $this->getJson($this->url(['organization_id' => 99999999]))
            ->assertStatus(404)
            ->assertJson(['message' => 'Organisasi tidak ditemukan.']);
    }

    public function test_staff_with_team_outside_organization_is_rejected(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-10 03:00:00');
        $staff = $this->staffInTeamAttachedTo($this->org('PT Lain'));
        $this->actingAs($staff, 'sanctum');

        $this->getJson($this->url(['organization_id' => $org->id]))
            ->assertStatus(403)
            ->assertJson(['message' => 'Anda tidak punya akses ke organisasi ini.']);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_staff_with_team_attached_can_download(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-10 03:00:00');

        $this->actingAs($this->staffInTeamAttachedTo($org), 'sanctum');
        $this->get($this->url(['organization_id' => $org->id]))->assertOk();
    }

    /** Sama dengan daftar tiket (ACC 2026-11-25 (b)): staf tanpa tim aktif tidak melihat tiket. */
    public function test_staf_tanpa_tim_ditolak_dan_ceo_boleh(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-10 03:00:00');

        $this->actingAs($this->userWithRole('viriyastaff'), 'sanctum');
        $this->getJson($this->url(['organization_id' => $org->id]))
            ->assertStatus(403)
            ->assertJson(['message' => 'Anda tidak punya akses ke organisasi ini.']);
        $this->assertArrayNotHasKey('data', $this->captured);

        $this->actingAs($this->userWithRole('viriyastaff', ['is_ceo' => true]), 'sanctum');
        $this->get($this->url(['organization_id' => $org->id]))->assertOk();
    }

    public function test_superadmin_gets_pdf_with_filename(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-10 03:00:00');
        $this->actingAsRole('superadmin');

        $res = $this->get($this->url(['organization_id' => $org->id, 'from' => '2026-11-01', 'to' => '2026-11-30']));

        $res->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $res->headers->get('content-type'));
        $this->assertStringContainsString(
            'report-tiket-pt-sinar-logistik-20261101-20261130.pdf',
            (string) $res->headers->get('content-disposition')
        );
        $this->assertStringContainsString('no-store', (string) $res->headers->get('cache-control'));
    }

    public function test_cors_exposes_content_disposition(): void
    {
        $org = $this->org();
        $this->actingAsRole('superadmin');

        $res = $this->withHeaders(['Origin' => 'http://localhost:3000'])
            ->get($this->url(['organization_id' => $org->id]));

        $res->assertOk();
        $this->assertStringContainsString(
            'content-disposition',
            strtolower((string) $res->headers->get('access-control-expose-headers'))
        );
    }

    // ------------------------------------------------------------------
    // Batas 500
    // ------------------------------------------------------------------

    public function test_more_than_500_tickets_is_refused_for_staff(): void
    {
        $org = $this->org();
        $this->bulkTickets($org, 501);
        $this->actingAs($this->staffInTeamAttachedTo($org), 'sanctum');

        $this->getJson($this->url(['organization_id' => $org->id]))
            ->assertStatus(422)
            ->assertJson(['message' => 'Ada 501 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal.']);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_more_than_500_tickets_message_mentions_excel_for_superadmin(): void
    {
        $org = $this->org();
        $this->bulkTickets($org, 501);
        $this->actingAsRole('superadmin');

        $this->getJson($this->url(['organization_id' => $org->id]))
            ->assertStatus(422)
            ->assertJson(['message' => 'Ada 501 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal, atau unduh Excel.']);
    }

    public function test_exactly_500_tickets_is_allowed(): void
    {
        $org = $this->org();
        $this->bulkTickets($org, 500);
        $this->actingAsRole('superadmin');

        $this->get($this->url(['organization_id' => $org->id]))->assertOk();
        $this->assertCount(500, $this->captured['data']['rows']);
    }

    // ------------------------------------------------------------------
    // Filter
    // ------------------------------------------------------------------

    public function test_date_filter_uses_wib_days(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-10-31 16:30:00', ['subject' => 'A 31 Okt 23.30 WIB']);
        $this->ticket($org, '2026-10-31 17:30:00', ['subject' => 'B 1 Nov 00.30 WIB']);
        $this->ticket($org, '2026-11-30 16:30:00', ['subject' => 'C 30 Nov 23.30 WIB']);
        $this->ticket($org, '2026-11-30 17:30:00', ['subject' => 'D 1 Des 00.30 WIB']);
        $this->actingAsRole('superadmin');

        $this->get($this->url(['organization_id' => $org->id, 'from' => '2026-11-01', 'to' => '2026-11-30']))->assertOk();

        $subjects = array_column($this->captured['data']['rows'], 'subject');
        $this->assertSame(['B 1 Nov 00.30 WIB', 'C 30 Nov 23.30 WIB'], $subjects);
    }

    public function test_only_to_date_is_accepted(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-30 16:30:00', ['subject' => 'Masuk']);
        $this->ticket($org, '2026-11-30 17:30:00', ['subject' => 'Lewat']);
        $this->actingAsRole('superadmin');

        $res = $this->get($this->url(['organization_id' => $org->id, 'to' => '2026-11-30']));

        $res->assertOk();
        $this->assertStringContainsString('report-tiket-pt-sinar-logistik-awal-20261130.pdf', (string) $res->headers->get('content-disposition'));
        $this->assertSame(['Masuk'], array_column($this->captured['data']['rows'], 'subject'));
        $this->assertStringContainsString('Sampai 30 Nov 2026', $this->html());
    }

    public function test_status_filter_closed_includes_legacy_close_and_open_is_exact(): void
    {
        $org = $this->org();
        $this->ticket($org, '2026-11-01 01:00:00', ['subject' => 'Open', 'status' => 'open']);
        $this->ticket($org, '2026-11-02 01:00:00', ['subject' => 'Jalan', 'status' => 'in_progress']);
        $this->ticket($org, '2026-11-03 01:00:00', ['subject' => 'Tutup', 'status' => 'closed']);
        $this->ticket($org, '2026-11-04 01:00:00', ['subject' => 'Tutup lama', 'status' => 'close']);
        $this->actingAsRole('superadmin');

        $this->get($this->url(['organization_id' => $org->id, 'status' => 'closed']))->assertOk();
        $this->assertSame(['Tutup', 'Tutup lama'], array_column($this->captured['data']['rows'], 'subject'));

        $this->get($this->url(['organization_id' => $org->id, 'status' => 'open']))->assertOk();
        $this->assertSame(['Open'], array_column($this->captured['data']['rows'], 'subject'));
    }

    public function test_other_organization_tickets_are_not_included(): void
    {
        $org = $this->org();
        $other = $this->org('PT Lain');
        $this->ticket($org, '2026-11-01 01:00:00', ['subject' => 'Punya kita']);
        $this->ticket($other, '2026-11-01 01:00:00', ['subject' => 'Punya orang lain']);
        $this->actingAsRole('superadmin');

        $this->get($this->url(['organization_id' => $org->id]))->assertOk();

        $html = $this->html();
        $this->assertStringContainsString('Punya kita', $html);
        $this->assertStringNotContainsString('Punya orang lain', $html);
    }

    // ------------------------------------------------------------------
    // Isi
    // ------------------------------------------------------------------

    public function test_content_summary_table_and_footer(): void
    {
        $org = $this->org();
        $creator = $this->userWithRole('custstaff', ['name' => 'Lina Marlina', 'organization_id' => $org->id]);
        $closer = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);

        $this->ticket($org, '2026-11-05 02:00:00', [
            'ticket_number' => 'TCK-12-20261105-0001', 'subject' => 'Pertama', 'created_by' => $creator->id,
            'status' => 'closed', 'closed_at' => Carbon::parse('2026-11-05 04:00:00', 'UTC'), 'closed_by' => $closer->id,
            'priority' => 'high',
        ]);
        $this->ticket($org, '2026-11-06 02:00:00', [
            'ticket_number' => 'TCK-12-20261106-0001', 'subject' => 'Kedua', 'created_by' => $creator->id,
            'status' => 'close', 'closed_at' => Carbon::parse('2026-11-06 06:00:00', 'UTC'),
        ]);
        $this->ticket($org, '2026-11-07 02:00:00', [
            'ticket_number' => 'TCK-12-20261107-0001', 'subject' => 'Ketiga', 'created_by' => $creator->id,
            'status' => 'in_progress',
        ]);
        $this->actingAs($this->staffInTeamAttachedTo($org, ['name' => 'Sari Wulandari']), 'sanctum');

        $this->get($this->url(['organization_id' => $org->id, 'from' => '2026-11-01']))->assertOk();
        $data = $this->captured['data'];

        $this->assertFalse($data['internal']);
        $this->assertSame([['Total tiket', '3'], ['Open', '1'], ['Closed', '2'], ['Rata-rata selesai', '3 jam 0 mnt']], $data['summary']);
        $this->assertSame(['Pertama', 'Kedua', 'Ketiga'], array_column($data['rows'], 'subject'));
        $this->assertSame([
            'number' => 'TCK-12-20261105-0001',
            'subject' => 'Pertama',
            'status' => 'Closed',
            'priority' => 'High',
            'created' => '05/11/26 09.00',
            'closed' => '05/11/26 11.00',
            'duration' => '2 jam 0 mnt',
            'creator' => 'Lina Marlina',
        ], $data['rows'][0]);
        $this->assertSame('—', $data['rows'][2]['closed']);
        $this->assertSame('—', $data['rows'][2]['duration']);
        $this->assertSame('In Progress', $data['rows'][2]['status']);

        $html = $this->html();
        foreach ([
            'Report Tiket',
            'PT Sinar Logistik',
            'Sejak 1 Nov 2026',
            'Semua',
            'Rata-rata selesai',
            'No. tiket',
            'Pembuat',
            'Dicetak oleh Sari Wulandari (Viriya) · 7 Des 2026 10.40 WIB',
        ] as $needle) {
            $this->assertStringContainsString($needle, $html, "Tidak ada: {$needle}");
        }
        $this->assertStringNotContainsString('SLA', $html);
        $this->assertStringNotContainsStringIgnoringCase('internal', $html);
    }

    public function test_empty_result_still_makes_pdf_with_message(): void
    {
        $org = $this->org();
        $this->actingAsRole('superadmin');

        $res = $this->get($this->url(['organization_id' => $org->id]));

        $res->assertOk();
        $this->assertStringContainsString('report-tiket-pt-sinar-logistik-semua.pdf', (string) $res->headers->get('content-disposition'));
        $data = $this->captured['data'];
        $this->assertSame([['Total tiket', '0'], ['Open', '0'], ['Closed', '0'], ['Rata-rata selesai', '—']], $data['summary']);
        $this->assertStringContainsString('Tidak ada tiket dengan filter ini.', $this->html());
        $this->assertStringContainsString('Semua tanggal', $this->html());
    }

    public function test_report_raises_low_memory_and_time_limits_but_never_lowers_higher_ones(): void
    {
        $mem = [\App\Http\Controllers\Api\TicketPdfController::class, 'raisedMemoryLimit'];
        $this->assertSame('256M', $mem('128M'));
        $this->assertSame('256M', $mem('134217728'));
        $this->assertNull($mem('256M'));
        $this->assertNull($mem('1G'));
        $this->assertNull($mem('-1'));

        $time = [\App\Http\Controllers\Api\TicketPdfController::class, 'raisedTimeLimit'];
        $this->assertSame(120, $time(30));
        $this->assertNull($time(0));
        $this->assertNull($time(300));
    }
}
