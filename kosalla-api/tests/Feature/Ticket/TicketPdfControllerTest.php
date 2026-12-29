<?php

namespace Tests\Feature\Ticket;

use App\Models\Branch;
use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\View;
use Tests\Feature\ApiTestCase;

/**
 * GET /api/tickets/{ticket}/pdf — PDF satu tiket (fitur 6).
 * Data yang dipakai controller untuk view ditangkap lewat View::composer,
 * lalu dirender ulang menjadi HTML untuk diperiksa isinya.
 */
class TicketPdfControllerTest extends ApiTestCase
{
    private \ArrayObject $captured;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Carbon::setTestNow(Carbon::parse('2026-12-07 03:40:00', 'UTC')); // 10.40 WIB

        $this->captured = new \ArrayObject();
        $box = $this->captured;
        View::composer('pdf.ticket-detail', function ($view) use ($box) {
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

        return view('pdf.ticket-detail', $data)->render();
    }

    /** Tiket lengkap: deskripsi, lampiran tiket, 2 pesan publik, 1 catatan internal berlampiran. */
    private function makeTicket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $branch = Branch::factory()->create(['organization_id' => $org->id, 'name' => 'Gudang Pusat']);
        $loc = Location::factory()->create(['organization_id' => $org->id, 'branch_id' => $branch->id, 'name' => 'Medan']);
        $item = InventoryItem::factory()->create(['organization_id' => $org->id, 'name' => 'Oracle Database 19c']);
        $team = TeamGroup::factory()->create(['name' => 'Database']);
        $customer = $this->userWithRole('custstaff', ['name' => 'Hendra Gunawan', 'organization_id' => $org->id]);
        $staff = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);

        $ticket = Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
            'location_id' => $loc->id,
            'inventory_item_id' => $item->id,
            'team_group_id' => $team->id,
            'assigned_to' => $staff->id,
            'created_by' => $customer->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Koneksi aplikasi putus tiap 30 menit',
            'category' => 'Database',
            'priority' => 'normal',
            'status' => 'open',
            'description_html' => '<p>Sejak update kemarin aplikasi putus.</p><img src="data:image/png;base64,AAAA"><script>alert(1)</script>',
            'created_at' => Carbon::parse('2026-11-21 02:14:00', 'UTC'),
        ], $attrs));

        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id,
            'ticket_comment_id' => null,
            'uploaded_by' => $customer->id,
            'original_name' => 'screenshot-awal.png',
            'size' => 310 * 1024,
        ]);

        $c1 = TicketComment::factory()->create([
            'ticket_id' => $ticket->id, 'user_id' => $customer->id, 'is_internal' => false,
            'body' => '<p>Log sudah saya lampirkan.</p>',
            'created_at' => Carbon::parse('2026-11-21 03:00:00', 'UTC'),
        ]);
        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => $c1->id, 'uploaded_by' => $customer->id,
            'original_name' => 'log-aplikasi-pc03.zip', 'size' => (int) round(2.4 * 1024 * 1024),
        ]);

        TicketComment::factory()->create([
            'ticket_id' => $ticket->id, 'user_id' => $staff->id, 'is_internal' => false,
            'body' => '<p>Baik Pak, kami cek.</p>',
            'created_at' => Carbon::parse('2026-11-21 04:00:00', 'UTC'),
        ]);

        $note = TicketComment::factory()->create([
            'ticket_id' => $ticket->id, 'user_id' => $staff->id, 'is_internal' => true,
            'body' => '<p>Cek timeout firewall dulu.</p>',
            'created_at' => Carbon::parse('2026-11-22 01:00:00', 'UTC'),
        ]);
        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => $note->id, 'uploaded_by' => $staff->id,
            'original_name' => 'catatan-rahasia.txt', 'size' => 512,
        ]);

        return $ticket;
    }

    private function staffInTeamAttachedTo(Organization $org, array $attrs = []): User
    {
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);
        $staff = $this->userWithRole('viriyastaff', $attrs);
        $team->users()->attach($staff->id, ['role' => 'engineer-staff', 'is_active' => true]);

        return $staff;
    }

    // ------------------------------------------------------------------
    // Akses
    // ------------------------------------------------------------------

    public function test_guest_is_rejected(): void
    {
        $ticket = $this->makeTicket();

        $this->getJson("/api/tickets/{$ticket->id}/pdf")->assertStatus(401);
    }

    public function test_customer_is_rejected_even_for_own_organization(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('custstaff', ['organization_id' => $ticket->organization_id]);

        $this->getJson("/api/tickets/{$ticket->id}/pdf")->assertStatus(403);
        $this->getJson("/api/tickets/{$ticket->id}/pdf?internal=1")->assertStatus(403);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_staff_with_team_outside_organization_is_rejected(): void
    {
        $ticket = $this->makeTicket();
        $other = Organization::factory()->create();
        $staff = $this->staffInTeamAttachedTo($other);
        $this->actingAs($staff, 'sanctum');

        $this->getJson("/api/tickets/{$ticket->id}/pdf")
            ->assertStatus(403)
            ->assertJson(['message' => 'Anda tidak punya akses ke tiket ini.']);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_staff_with_team_attached_to_organization_can_download(): void
    {
        $ticket = $this->makeTicket();
        $staff = $this->staffInTeamAttachedTo($ticket->organization);
        $this->actingAs($staff, 'sanctum');

        $this->get("/api/tickets/{$ticket->id}/pdf")->assertOk();
    }

    /** Sama dengan detail tiket (ACC 2026-11-25 (b)): staf tanpa tim aktif tidak melihat tiket. */
    public function test_staf_tanpa_tim_ditolak(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('viriyastaff');

        $this->getJson("/api/tickets/{$ticket->id}/pdf")
            ->assertStatus(403)
            ->assertJson(['message' => 'Anda tidak punya akses ke tiket ini.']);
        $this->getJson("/api/tickets/{$ticket->id}/pdf?internal=1")->assertStatus(403);
        $this->assertArrayNotHasKey('data', $this->captured);
    }

    public function test_ceo_tanpa_tim_bisa_mengunduh(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('viriyastaff', ['is_ceo' => true]);

        $res = $this->get("/api/tickets/{$ticket->id}/pdf");

        $res->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $res->headers->get('content-type'));
    }

    /** PM proyek boleh membuka tiket proyeknya (fitur 12), jadi boleh juga mengunduh PDF-nya. */
    public function test_pm_proyek_tiket_bisa_mengunduh_walau_timnya_tidak_terhubung(): void
    {
        $ticket = $this->makeTicket();
        $pm = $this->userWithRole('viriyastaff');
        $project = \App\Models\Project::create([
            'organization_id' => $ticket->organization_id, 'name' => 'Migrasi Data Gudang',
            'pm_user_id' => $pm->id, 'is_active' => true,
        ]);
        $ticket->forceFill(['project_id' => $project->id])->save();
        $this->actingAs($pm, 'sanctum');

        $this->get("/api/tickets/{$ticket->id}/pdf")->assertOk();
    }

    public function test_missing_ticket_returns_404(): void
    {
        $this->actingAsRole('superadmin');

        $this->getJson('/api/tickets/99999999/pdf')->assertStatus(404);
    }

    // ------------------------------------------------------------------
    // Catatan internal
    // ------------------------------------------------------------------

    public function test_without_internal_flag_internal_notes_and_their_attachments_are_excluded(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('superadmin', ['name' => 'Admin Viriya']);

        $res = $this->get("/api/tickets/{$ticket->id}/pdf");

        $res->assertOk();
        $disposition = (string) $res->headers->get('content-disposition');
        $this->assertStringContainsString('TCK-7-20261121-0012.pdf', $disposition);
        $this->assertStringNotContainsString('internal', $disposition);
        $this->assertStringContainsString('no-store', (string) $res->headers->get('cache-control'));

        $data = $this->captured['data'];
        $this->assertFalse($data['internal']);
        $this->assertCount(2, $data['messages']);

        $html = $this->html();
        $this->assertStringNotContainsString('Cek timeout firewall', $html);
        $this->assertStringNotContainsString('catatan-rahasia.txt', $html);
        $this->assertStringNotContainsStringIgnoringCase('internal', $html);
        $this->assertStringContainsString('Percakapan · 2 pesan', $html);
    }

    public function test_with_internal_flag_notes_are_included_and_marked(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAs($this->staffInTeamAttachedTo($ticket->organization, ['name' => 'Sari Wulandari']), 'sanctum');

        $res = $this->get("/api/tickets/{$ticket->id}/pdf?internal=1");

        $res->assertOk();
        $this->assertStringContainsString('TCK-7-20261121-0012-internal.pdf', (string) $res->headers->get('content-disposition'));

        $html = $this->html();
        $this->assertStringContainsString('INTERNAL · JANGAN DIKIRIM KE CUSTOMER', $html);
        $this->assertStringContainsString('Cek timeout firewall dulu.', $html);
        $this->assertStringContainsString('Catatan internal', $html);
        $this->assertStringContainsString('catatan-rahasia.txt (512 B)', $html);
        $this->assertStringContainsString('Percakapan · 3 pesan, termasuk catatan internal', $html);
        $this->assertStringContainsString('· INTERNAL', $html);
    }

    public function test_internal_false_string_is_treated_as_not_internal(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('superadmin');

        $this->get("/api/tickets/{$ticket->id}/pdf?internal=0")->assertOk();

        $this->assertFalse($this->captured['data']['internal']);
    }

    // ------------------------------------------------------------------
    // Isi
    // ------------------------------------------------------------------

    public function test_content_has_ticket_data_conversation_and_footer(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('superadmin', ['name' => 'Admin Viriya']);

        $this->get("/api/tickets/{$ticket->id}/pdf")->assertOk();
        $html = $this->html();

        foreach ([
            'Detail Tiket',
            'TCK-7-20261121-0012',
            'Koneksi aplikasi putus tiap 30 menit',
            'CV Mitra Agro',
            'Gudang Pusat · Medan',
            'Oracle Database 19c',
            'Normal',
            '21/11/2026 09.14 · Hendra Gunawan',
            'Belum ditutup',
            'Terbuka',
            '16 hari 1 jam',          // 21/11 09.14 → 7/12 10.40 WIB
            'Database · Andi Pratama',
            'Sejak update kemarin aplikasi putus.',
            '[gambar]',
            'screenshot-awal.png (310 KB)',
            'Hendra Gunawan (Customer)',
            'Andi Pratama (Viriya)',
            'Lampiran: log-aplikasi-pc03.zip (2,4 MB)',
            'Dicetak oleh Admin Viriya (Viriya) · 7 Des 2026 10.40 WIB',
        ] as $needle) {
            $this->assertStringContainsString($needle, $html, "Tidak ada: {$needle}");
        }

        $this->assertStringNotContainsString('<script', $html);
        $this->assertStringNotContainsString('alert(1)', $html);
        $this->assertStringNotContainsString('data:image', $html);
        $this->assertStringNotContainsString('SLA', $html);

        // Urut dari pesan pertama.
        $this->assertLessThan(
            strpos($html, 'Baik Pak, kami cek.'),
            strpos($html, 'Log sudah saya lampirkan.')
        );
    }

    public function test_closed_ticket_shows_closer_and_handling_time(): void
    {
        $closer = $this->userWithRole('viriyastaff', ['name' => 'Dimas Saputra']);
        $ticket = $this->makeTicket([
            'status' => 'closed',
            'closed_at' => Carbon::parse('2026-11-21 05:40:00', 'UTC'),
            'closed_by' => $closer->id,
        ]);
        $this->actingAsRole('superadmin');

        $this->get("/api/tickets/{$ticket->id}/pdf")->assertOk();
        $html = $this->html();

        $this->assertStringContainsString('21/11/2026 12.40 · Dimas Saputra', $html);
        $this->assertStringContainsString('Lama penanganan', $html);
        $this->assertStringContainsString('3 jam 26 mnt', $html);
        $this->assertStringContainsString('Closed', $html);
    }

    public function test_plain_text_body_keeps_line_breaks(): void
    {
        $ticket = $this->makeTicket();
        TicketComment::factory()->create([
            'ticket_id' => $ticket->id, 'user_id' => $ticket->created_by, 'is_internal' => false,
            'body' => "Teks biasa & lain
baris dua",
            'created_at' => Carbon::parse('2026-11-23 01:00:00', 'UTC'),
        ]);
        $this->actingAsRole('superadmin');

        $this->get("/api/tickets/{$ticket->id}/pdf")->assertOk();
        $html = $this->html();

        $this->assertStringContainsString('Teks biasa &amp; lain<br', $html);
        $this->assertStringContainsString('baris dua', $html);
    }
}
