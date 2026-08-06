<?php

namespace Tests\Feature\Export;

use App\Exports\TicketReportExport;
use App\Models\Organization;
use App\Models\Ticket;
use App\Services\TicketSlaService;
use Maatwebsite\Excel\Facades\Excel;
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
}
