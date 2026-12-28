<?php

namespace Tests\Feature\Portal;

use App\Models\Contract;
use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\Organization;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/**
 * Feature tests for PortalTicketController.
 *
 * Routes (prefix /api/portal, middleware master_role:custstaff,viriyastaff,superadmin):
 *  - GET    tickets            -> index
 *  - POST   tickets            -> store (+ active_contract middleware)
 *  - GET    tickets/{ticket}   -> show
 */
class PortalTicketControllerTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();

        // active_contract + master_role middleware use the cache. Org ids can be
        // reused across rolled-back tests, so flush to avoid stale contract flags.
        Cache::flush();

        // Never actually deliver ticket notifications during tests.
        Notification::fake();
    }

    private function activeContractFor(Organization $org): Contract
    {
        return Contract::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'active',
            'start_date'      => now()->subDay(),
            'end_date'        => now()->addYear(),
        ]);
    }

    // ---------------------------------------------------------------------
    // AUTH / GUEST
    // ---------------------------------------------------------------------

    public function test_guest_cannot_list_tickets(): void
    {
        $this->getJson('/api/portal/tickets')->assertStatus(401);
    }

    public function test_guest_cannot_store_ticket(): void
    {
        $this->postJson('/api/portal/tickets', [])->assertStatus(401);
    }

    public function test_guest_cannot_show_ticket(): void
    {
        $ticket = Ticket::factory()->create();

        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertStatus(401);
    }

    // ---------------------------------------------------------------------
    // INDEX
    // ---------------------------------------------------------------------

    public function test_index_lists_only_the_users_org_tickets(): void
    {
        $org      = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $mine = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by'      => $user->id,
            'ticket_number'   => 'TCK-MINE-0001',
        ]);

        $others = Ticket::factory()->create([
            'organization_id' => $otherOrg->id,
            'ticket_number'   => 'TCK-OTHER-0001',
        ]);

        $this->getJson('/api/portal/tickets')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonCount(1, 'data')
            ->assertJsonFragment(['ticket_number' => 'TCK-MINE-0001'])
            ->assertJsonMissing(['ticket_number' => 'TCK-OTHER-0001']);
    }

    public function test_index_returns_422_when_user_has_no_organization(): void
    {
        // custstaff without organization_id -> controller short-circuits with 422.
        $this->actingAsRole('custstaff');

        $this->getJson('/api/portal/tickets')
            ->assertStatus(422)
            ->assertJsonPath('message', 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.');
    }

    // ---------------------------------------------------------------------
    // STORE
    // ---------------------------------------------------------------------

    public function test_store_creates_ticket_with_generated_number_when_contract_active(): void
    {
        $org      = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);
        $this->activeContractFor($org);

        $user = $this->actingAsRole('custstaff', [
            'organization_id' => $org->id,
            'location_id'     => $location->id,
        ]);

        $inventory = InventoryItem::factory()->create(['organization_id' => $org->id]);

        $expectedNumber = "TCK-{$org->id}-" . now()->format('Ymd') . '-0001';

        $this->postJson('/api/portal/tickets', [
            'subject'           => 'Printer not working',
            'description_html'  => '<p>Please help, the printer is down.</p>',
            'category'          => 'hardware',
            'inventory_item_id' => $inventory->id,
            'priority'          => 'high',
        ])
            ->assertStatus(201)
            ->assertJsonPath('message', 'Ticket created')
            ->assertJsonPath('data.subject', 'Printer not working')
            ->assertJsonPath('data.ticket_number', $expectedNumber);

        $this->assertDatabaseHas('tickets', [
            'organization_id' => $org->id,
            'location_id'     => $location->id,
            'created_by'      => $user->id,
            'subject'         => 'Printer not working',
            'status'          => 'open',
            'priority'        => 'high',
            'ticket_number'   => $expectedNumber,
        ]);
    }

    public function test_store_validation_fails_with_422_when_required_fields_missing(): void
    {
        $org      = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);
        $this->activeContractFor($org);

        $this->actingAsRole('custstaff', [
            'organization_id' => $org->id,
            'location_id'     => $location->id,
        ]);

        // Missing subject + description_html.
        $this->postJson('/api/portal/tickets', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['subject', 'description_html']);
    }

    public function test_store_is_blocked_without_active_contract(): void
    {
        $org      = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);

        // No contract created -> EnsureActiveContract middleware returns 403.
        $this->actingAsRole('custstaff', [
            'organization_id' => $org->id,
            'location_id'     => $location->id,
        ]);

        $this->postJson('/api/portal/tickets', [
            'subject'          => 'Blocked ticket',
            'description_html' => '<p>Should be blocked.</p>',
        ])
            ->assertStatus(403);

        $this->assertDatabaseMissing('tickets', ['subject' => 'Blocked ticket']);
    }

    // ---------------------------------------------------------------------
    // SHOW
    // ---------------------------------------------------------------------

    public function test_show_returns_own_org_ticket(): void
    {
        $org  = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by'      => $user->id,
        ]);

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonPath('data.id', $ticket->id)
            ->assertJsonPath('data.organization_id', $org->id);
    }

    public function test_show_includes_closer_name_for_closed_ticket(): void
    {
        $org  = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $closer = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by'      => $user->id,
            'status'          => 'closed',
            'closed_by'       => $closer->id,
            'closed_at'       => now(),
        ]);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();

        $res->assertJsonPath('data.closed_by_name', 'Andi Pratama')
            ->assertJsonPath('data.closed_by', $closer->id);
        $this->assertNotNull($res->json('data.closed_at'));
    }

    public function test_show_closer_name_is_null_for_open_ticket(): void
    {
        $org  = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by'      => $user->id,
        ]);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();

        $this->assertArrayHasKey('closed_by_name', $res->json('data'));
        $this->assertNull($res->json('data.closed_by_name'));
    }

    public function test_show_forbids_custstaff_from_viewing_other_org_ticket(): void
    {
        $org      = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create(['organization_id' => $otherOrg->id]);

        $this->getJson("/api/portal/tickets/{$ticket->id}")
            ->assertStatus(403)
            ->assertJsonPath('message', 'Anda tidak punya akses untuk tindakan ini.');
    }

    // ---------------------------------------------------------------------
    // REDESIGN (SPEC 2026-12-18 §6.4): chip tahap + jalur status
    // ---------------------------------------------------------------------

    public function test_index_stage_filter_counts_and_row_fields(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id, 'name' => 'Budi Santoso']);
        $staff = User::factory()->create(['master_role_id' => 2, 'name' => 'Andi Engineer']);
        $projectId = \Illuminate\Support\Facades\DB::table('projects')->insertGetId([
            'organization_id' => $org->id, 'name' => 'Gudang Tahap 2', 'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        $assigned = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'open', 'assigned_to' => $staff->id, 'project_id' => $projectId]);
        \App\Models\TicketComment::create(['ticket_id' => $assigned->id, 'user_id' => $staff->id, 'body' => 'Kami cek', 'is_internal' => false]);
        $fresh = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'open', 'assigned_to' => null]);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'in_progress']);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'closed', 'closed_at' => now()]);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'resolved']);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'status' => 'open', 'is_internal' => true, 'ticket_number' => 'INT-20261221-0001']);

        $all = $this->getJson('/api/portal/tickets')->assertOk()
            ->assertJsonPath('stage_counts', ['berjalan' => 3, 'selesai' => 2, 'semua' => 5])
            ->assertJsonPath('total', 5);
        $rows = collect($all->json('data'))->keyBy('id');
        $this->assertSame('dikerjakan', $rows[$assigned->id]['stage']);
        $this->assertSame('Andi Engineer', $rows[$assigned->id]['last_actor_name']);
        $this->assertSame('viriya', $rows[$assigned->id]['last_actor_side']);
        $this->assertSame(['id' => $projectId, 'name' => 'Gudang Tahap 2'], $rows[$assigned->id]['project_info']);
        $this->assertSame('diterima', $rows[$fresh->id]['stage']);
        $this->assertNull($rows[$fresh->id]['last_actor_side']);
        $this->assertNull($rows[$fresh->id]['project_info']);
        $this->assertNotNull($rows[$fresh->id]['last_activity_at']);

        $done = $this->getJson('/api/portal/tickets?stage=selesai')->assertOk()
            ->assertJsonPath('total', 2)
            ->assertJsonPath('stage_counts.semua', 5);
        $this->assertSame(['selesai', 'selesai'], array_column($done->json('data'), 'stage'));

        $this->getJson('/api/portal/tickets?stage=berjalan')->assertOk()->assertJsonPath('total', 3);
        $this->getJson('/api/portal/tickets?stage=ngawur')->assertOk()->assertJsonPath('total', 5);
    }

    public function test_show_includes_project_info(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $projectId = \Illuminate\Support\Facades\DB::table('projects')->insertGetId([
            'organization_id' => $org->id, 'name' => 'Gudang Tahap 2', 'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $with = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id, 'project_id' => $projectId]);
        $without = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $user->id]);

        $this->getJson("/api/portal/tickets/{$with->id}")->assertOk()
            ->assertJsonPath('data.project_info', ['id' => $projectId, 'name' => 'Gudang Tahap 2']);
        $this->getJson("/api/portal/tickets/{$without->id}")->assertOk()
            ->assertJsonPath('data.project_info', null);
    }

    /** Tiga tiket: lewat target (ada PIC), tertutup, dan baru (tanpa PIC). */
    private function slaListFixture(): array
    {
        SlaSetting::query()->delete();
        SlaSetting::create(['viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 2, 'customer_unit' => 'hari', 'business_hours' => false]);
        [$org, $location] = $this->orgWithContract();
        $andi = $this->member($this->division($org), 'engineer-staff', ['name' => 'Andi Engineer', 'organization_id' => $org->id]);
        $cust = $this->customer($org, $location);
        $base = ['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open'];

        return [
            'org'    => $org,
            'andi'   => $andi,
            'cust'   => $cust,
            'late'   => Ticket::factory()->create(['assigned_to' => $andi->id, 'created_at' => now()->subHours(6)] + $base),
            'closed' => Ticket::factory()->create(['status' => 'closed', 'assigned_to' => $andi->id, 'created_at' => now()->subDays(2), 'closed_at' => now()->subDay()] + $base),
            'fresh'  => Ticket::factory()->create(['created_at' => now()->subMinutes(30)] + $base),
        ];
    }

    public function test_index_staf_dan_superadmin_menerima_sla_dan_nama_pic(): void
    {
        $f = $this->slaListFixture();
        $superadmin = $this->userWithRole('superadmin', ['organization_id' => $f['org']->id]);

        foreach ([$f['andi'], $superadmin] as $user) {
            Sanctum::actingAs($user);
            $rows = collect($this->getJson('/api/portal/tickets')->assertOk()->assertJsonCount(3, 'data')->json('data'))->keyBy('id');

            $late = $rows[$f['late']->id];
            $this->assertSame('viriya', $late['sla']['side']);
            $this->assertTrue($late['sla']['late']);
            $this->assertLessThan(0, $late['sla']['minutes_left']);
            $this->assertSame('Andi Engineer', $late['pic_name']);

            $this->assertArrayHasKey('sla', $rows[$f['closed']->id]);
            $this->assertNull($rows[$f['closed']->id]['sla']);
            $this->assertSame('Andi Engineer', $rows[$f['closed']->id]['pic_name']);

            $fresh = $rows[$f['fresh']->id];
            $this->assertFalse($fresh['sla']['late']);
            $this->assertGreaterThan(0, $fresh['sla']['minutes_left']);
            $this->assertArrayHasKey('pic_name', $fresh);
            $this->assertNull($fresh['pic_name']);
        }
    }

    public function test_index_customer_tidak_menerima_sla_maupun_nama_pic(): void
    {
        $f = $this->slaListFixture();
        Sanctum::actingAs($f['cust']);

        $rows = $this->getJson('/api/portal/tickets')->assertOk()->assertJsonCount(3, 'data')->json('data');

        foreach ($rows as $row) {
            $this->assertArrayNotHasKey('sla', $row);
            $this->assertArrayNotHasKey('pic_name', $row);
        }
    }

    public function test_index_cari_tidak_membedakan_huruf_besar_kecil(): void
    {
        $f = $this->slaListFixture();
        $f['late']->update(['subject' => 'Gateway BI-FAST tidak merespons', 'ticket_number' => 'TCK-CARI-0001']);
        $f['fresh']->update(['subject' => 'Laporan stok kosong', 'ticket_number' => 'TCK-LAIN-0002']);

        foreach ([$f['andi'], $f['cust']] as $user) {
            Sanctum::actingAs($user);
            $this->getJson('/api/portal/tickets?q=gateway')->assertOk()
                ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $f['late']->id);
            $this->getJson('/api/portal/tickets?q=tck-cari')->assertOk()
                ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $f['late']->id);
        }
    }
}
