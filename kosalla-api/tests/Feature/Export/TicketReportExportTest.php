<?php

namespace Tests\Feature\Export;

use App\Exports\TicketReportExport;
use App\Models\Organization;
use App\Models\Ticket;
use App\Services\TicketSlaService;
use Illuminate\Support\Carbon;
use Maatwebsite\Excel\Facades\Excel;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use Tests\Feature\ApiTestCase;

class TicketReportExportTest extends ApiTestCase
{
    private function buildExport(Organization $org, array $ctorTail): TicketReportExport
    {
        $tickets = Ticket::factory()->count(3)->create([
            'organization_id' => $org->id,
            'status' => 'closed',
            'closed_at' => now(),
        ]);

        $sla = app(TicketSlaService::class);
        $now = now();
        $summary = $sla->summary($tickets, $now);
        $perTicket = $tickets->mapWithKeys(fn ($t) => [$t->id => $sla->forTicket($t, $now)])->all();

        return new TicketReportExport(
            $org,
            $tickets,
            $summary,
            $perTicket,
            ...$ctorTail
        );
    }

    public function test_renders_xlsx_without_filters(): void
    {
        $org = Organization::factory()->create(['name' => 'Acme Export']);
        $export = $this->buildExport($org, [null, null, null, false]);

        $raw = Excel::raw($export, \Maatwebsite\Excel\Excel::XLSX);

        $this->assertNotEmpty($raw);
    }

    public function test_renders_xlsx_with_filters_and_capped(): void
    {
        $org = Organization::factory()->create(['name' => 'Beta Export']);
        // from/to/status terisi + capped=true -> jalur meta & peringatan cap di RingkasanSheet
        $export = $this->buildExport($org, ['2026-01-01', '2026-12-31', 'closed', true]);

        $raw = Excel::raw($export, \Maatwebsite\Excel\Excel::XLSX);

        $this->assertNotEmpty($raw);
    }

    public function test_lembar_data_tiket_punya_kolom_durasi_diisi_manual(): void
    {
        config(['sla.target_hours' => 4]);
        $org = Organization::factory()->create();
        $now = now()->startOfSecond();
        $base = [
            'organization_id' => $org->id,
            'status' => 'closed',
            'created_at' => $now->copy()->subMinutes(7),
            'closed_at' => $now,
        ];
        $tickets = collect([
            Ticket::factory()->create($base + ['work_minutes' => 300]),
            Ticket::factory()->create($base),
        ]);

        $sla = app(TicketSlaService::class);
        $perTicket = $tickets->mapWithKeys(fn ($t) => [$t->id => $sla->forTicket($t, $now)])->all();
        $export = new TicketReportExport($org, $tickets, $sla->summary($tickets, $now), $perTicket, null, null, null);

        $rows = $export->sheets()[1]->array();
        $this->assertSame([11, 11, 11], array_map('count', $rows));
        $this->assertSame('Durasi diisi manual', $rows[0][10]);
        $this->assertSame(['5 jam', 'Lewat SLA', 'Ya'], [$rows[1][6], $rows[1][7], $rows[1][10]]);
        $this->assertSame(['7 mnt', 'Tepat waktu', ''], [$rows[2][6], $rows[2][7], $rows[2][10]]);

        // Berkas jadi: kolom K ikut gaya kepala, border, rata tengah, dan lebar.
        $path = tempnam(sys_get_temp_dir(), 'xlsx');
        try {
            file_put_contents($path, Excel::raw($export, \Maatwebsite\Excel\Excel::XLSX));
            $sheet = IOFactory::createReader('Xlsx')->load($path)->getSheetByName('Data Tiket');
        } finally {
            unlink($path);
        }

        $this->assertSame('K', $sheet->getHighestColumn());
        $this->assertSame('Durasi diisi manual', $sheet->getCell('K1')->getValue());
        $this->assertSame('Ya', $sheet->getCell('K2')->getValue());
        $this->assertSame('', (string) $sheet->getCell('K3')->getValue());
        $this->assertSame('0D9488', $sheet->getStyle('K1')->getFill()->getStartColor()->getRGB());
        $this->assertSame(Border::BORDER_THIN, $sheet->getStyle('K3')->getBorders()->getRight()->getBorderStyle());
        $this->assertSame(Alignment::HORIZONTAL_CENTER, $sheet->getStyle('K2')->getAlignment()->getHorizontal());
        $this->assertEqualsWithDelta(22, $sheet->getColumnDimension('K')->getWidth(), 0.01);
    }

    public function test_jam_di_berkas_memakai_wib(): void
    {
        $this->travelTo(Carbon::parse('2026-12-30 18:15:00', 'UTC'));
        $org = Organization::factory()->create();
        $base = ['organization_id' => $org->id];
        $tickets = collect([
            // Kasus nyata: dibuat 11.33 WIB, dulu tertulis 04.33.
            Ticket::factory()->create($base + ['status' => 'open', 'created_at' => Carbon::parse('2026-12-30 04:33:00', 'UTC')]),
            // Ditutup lewat tengah malam WIB: tanggalnya ikut berganti.
            Ticket::factory()->create($base + [
                'status' => 'closed',
                'created_at' => Carbon::parse('2026-12-30 16:00:00', 'UTC'),
                'closed_at' => Carbon::parse('2026-12-30 18:00:00', 'UTC'),
            ]),
        ]);
        $sla = app(TicketSlaService::class);
        $export = new TicketReportExport($org, $tickets, $sla->summary($tickets, now()), [], null, null, null);

        [$ringkasan, $data] = array_map(fn ($sheet) => $sheet->array(), $export->sheets());

        $this->assertSame(['30/12/2026 11.33', '—'], [$data[1][4], $data[1][5]]);
        $this->assertSame(['30/12/2026 23.00', '31/12/2026 01.00'], [$data[2][4], $data[2][5]]);
        $this->assertSame(['Dibuat (WIB)', 'Ditutup (WIB)'], [$data[0][4], $data[0][5]]);

        $this->assertSame(['Digenerate pada', '31/12/2026 01.15 WIB'], $ringkasan[3]);
    }
}
