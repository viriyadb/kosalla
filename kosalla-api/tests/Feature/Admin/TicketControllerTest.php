<?php

namespace Tests\Feature\Admin;

use App\Exports\TicketReportExport;
use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Carbon;
use Maatwebsite\Excel\Facades\Excel;
use Tests\Feature\ApiTestCase;

/**
 * Feature test untuk App\Http\Controllers\Api\TicketController.
 * Route grup /api/admin dengan middleware master_role:superadmin.
 */
class TicketControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_admin_tickets(): void
    {
        $this->getJson('/api/admin/tickets')
            ->assertStatus(401);
    }

    public function test_index_lists_tickets_for_user_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'subject'         => 'Printer rusak',
        ]);

        // Tiket di organisasi lain tidak boleh muncul (scoped ke org user).
        $other = Ticket::factory()->create();

        $this->getJson('/api/admin/tickets')
            ->assertOk()
            ->assertJsonStructure(['data', 'current_page', 'total'])
            ->assertJsonFragment(['ticket_number' => $ticket->ticket_number])
            ->assertJsonMissing(['ticket_number' => $other->ticket_number]);
    }

    public function test_index_returns_422_when_user_has_no_organization(): void
    {
        $this->actingAsRole('superadmin', ['organization_id' => null]);

        $this->getJson('/api/admin/tickets')
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.']);
    }

    public function test_store_creates_ticket_with_valid_payload(): void
    {
        Notification::fake();

        $org = Organization::factory()->create();
        $user = $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $payload = [
            'subject'          => 'Aplikasi error saat login',
            'description_html' => '<p>Detail masalah</p>',
            'priority'         => 'high',
            'category'         => 'software',
        ];

        $response = $this->postJson('/api/admin/tickets', $payload)
            ->assertStatus(201)
            ->assertJsonFragment(['subject' => 'Aplikasi error saat login']);

        $this->assertDatabaseHas('tickets', [
            'organization_id' => $org->id,
            'created_by'      => $user->id,
            'subject'         => 'Aplikasi error saat login',
            'priority'        => 'high',
            'status'          => 'open',
        ]);
    }

    public function test_store_validates_required_fields(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $this->postJson('/api/admin/tickets', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['subject', 'description_html']);
    }

    public function test_show_returns_ticket_in_user_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonFragment(['id' => $ticket->id]);
    }

    public function test_show_forbidden_for_ticket_of_other_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        // Tiket di organisasi berbeda → controller mengembalikan 403.
        $ticket = Ticket::factory()->create();

        $this->getJson("/api/admin/tickets/{$ticket->id}")
            ->assertStatus(403);
    }

    public function test_admin_index_lists_tickets_for_selected_organization(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/organizations/{$org->id}/tickets")
            ->assertOk()
            ->assertJsonStructure(['data', 'sla_summary' => ['total', 'open', 'closed']])
            ->assertJsonFragment(['id' => $ticket->id]);
    }

    public function test_export_report_returns_download(): void
    {
        Excel::fake();

        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/organizations/{$org->id}/tickets/export")
            ->assertOk();
    }

    public function test_force_destroy_permanently_deletes_ticket(): void
    {
        $this->actingAsRole('superadmin');

        $ticket = Ticket::factory()->create();

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Tiket dihapus permanen.',
                'id'      => $ticket->id,
            ]);

        $this->assertDatabaseMissing('tickets', ['id' => $ticket->id]);
    }

    public function test_guest_cannot_force_destroy_ticket(): void
    {
        $ticket = Ticket::factory()->create();

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")
            ->assertStatus(401);

        $this->assertDatabaseHas('tickets', ['id' => $ticket->id]);
    }

    /** Satu tiket ditutup dalam 7 menit dengan jam pengerjaan 300 menit, satu tanpa. */
    private function tiketManualDanBiasa(Organization $org): array
    {
        config(['sla.target_hours' => 4]);
        $closedAt = now()->startOfSecond();
        $base = [
            'organization_id' => $org->id,
            'status'          => 'closed',
            'created_at'      => $closedAt->copy()->subMinutes(7),
            'closed_at'       => $closedAt,
        ];

        return [
            Ticket::factory()->create($base + ['work_minutes' => 300, 'work_note' => 'Catatan rahasia staf.']),
            Ticket::factory()->create($base),
        ];
    }

    public function test_admin_index_membawa_duration_manual(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        [$manual, $biasa] = $this->tiketManualDanBiasa($org);

        $res = $this->getJson("/api/admin/organizations/{$org->id}/tickets")->assertOk();
        $rows = collect($res->json('data'))->keyBy('id');

        $this->assertSame(18_000_000, $rows[$manual->id]['duration_ms']);
        $this->assertSame('breached', $rows[$manual->id]['sla_status']);
        $this->assertTrue($rows[$manual->id]['duration_manual']);

        $this->assertSame(420_000, $rows[$biasa->id]['duration_ms']);
        $this->assertSame('within', $rows[$biasa->id]['sla_status']);
        $this->assertFalse($rows[$biasa->id]['duration_manual']);

        $this->assertSame(1, $res->json('sla_summary.within_sla'));
        $this->assertSame(1, $res->json('sla_summary.breached_sla'));
        $this->assertEquals((18_000_000 + 420_000) / 2, $res->json('sla_summary.avg_ms'));

        foreach (['work_note', 'work_minutes', 'work_date', 'work_by', 'work_at', 'Catatan rahasia staf.'] as $terlarang) {
            $this->assertStringNotContainsString($terlarang, $res->getContent());
        }
    }

    public function test_export_report_memakai_jam_pengerjaan(): void
    {
        Excel::fake();
        $this->travelTo(now()->startOfSecond());
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create(['name' => 'Org Jam']);
        [$manual] = $this->tiketManualDanBiasa($org);

        $this->getJson("/api/admin/organizations/{$org->id}/tickets/export")->assertOk();

        Excel::assertDownloaded(
            'report-tiket-org-jam-'.now('Asia/Jakarta')->format('Ymd-His').'.xlsx',
            function (TicketReportExport $export) use ($manual) {
                $row = collect($export->sheets()[1]->array())->firstWhere(0, $manual->ticket_number);

                return $row[6] === '5 jam' && $row[7] === 'Lewat SLA' && $row[10] === 'Ya';
            }
        );
    }

    public function test_export_menyaring_tanggal_per_hari_wib(): void
    {
        Excel::fake();
        // 31 Des 01.30 WIB = 30 Des 18.30 UTC.
        $this->travelTo(Carbon::parse('2026-12-30 18:30:00', 'UTC'));
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create(['name' => 'Org Batas']);
        $buat = fn (string $utc, string $status = 'open') => Ticket::factory()->create([
            'organization_id' => $org->id,
            'status'          => $status,
            'created_at'      => Carbon::parse($utc, 'UTC'),
        ]);
        $buat('2026-12-29 16:59:59');                    // 29 Des 23.59 WIB
        $awal = $buat('2026-12-29 17:00:00');            // 30 Des 00.00 WIB
        $akhir = $buat('2026-12-30 16:59:59', 'close');  // 30 Des 23.59 WIB, status lama
        $buat('2026-12-30 17:00:00');                    // 31 Des 00.00 WIB

        $nomor = fn (TicketReportExport $export) => collect($export->sheets()[1]->array())->skip(1)->pluck(0)->all();
        $url = "/api/admin/organizations/{$org->id}/tickets/export?from=2026-12-30&to=2026-12-30";
        $berkas = 'report-tiket-org-batas-20261231-013000.xlsx';

        $this->getJson($url)->assertOk();
        Excel::assertDownloaded($berkas, function (TicketReportExport $export) use ($nomor, $awal, $akhir) {
            $this->assertSame([$awal->ticket_number, $akhir->ticket_number], $nomor($export));

            return true;
        });

        // Status lama "close" ikut terhitung selesai, sama seperti laporan PDF.
        $this->getJson($url . '&status=closed')->assertOk();
        Excel::assertDownloaded($berkas, function (TicketReportExport $export) use ($nomor, $akhir) {
            $this->assertSame([$akhir->ticket_number], $nomor($export));

            return true;
        });
    }
}
