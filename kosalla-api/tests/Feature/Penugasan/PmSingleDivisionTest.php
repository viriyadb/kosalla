<?php

namespace Tests\Feature\Penugasan;

use App\Models\Project;
use App\Models\Ticket;
use App\Models\TicketEvent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Proyek ber-PM dengan SATU divisi: tiket yang produknya ditangani divisi itu
 * langsung ke divisi tersebut (tanpa antrean PM). Produk divisi lain → PM dulu.
 */
class PmSingleDivisionTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org, 'Tim Database');
        $support = $this->division($org, 'Tim Support');
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $this->member($support);
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']);
        $project = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $pm->id, 'is_active' => true]);
        $project->teamGroups()->sync([$db->id]);
        $oracle = $this->productFor($org, $db, 'Oracle Database');
        $gudang = $this->productFor($org, $support, 'Aplikasi Gudang');
        $cust = $this->customer($org, $location);
        Sanctum::actingAs($cust);

        $this->s = compact('db', 'support', 'sari', 'pm', 'project', 'oracle', 'gudang', 'cust');
    }

    private function create($item): Ticket
    {
        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($item, ['project_id' => $this->s['project']->id]))
            ->assertCreated()->json('data.id');

        return Ticket::findOrFail($id);
    }

    public function test_produk_divisi_proyek_langsung_ke_divisi_tanpa_pm(): void
    {
        $t = $this->create($this->s['oracle']);

        $this->assertSame($this->s['db']->id, (int) $t->team_group_id);
        $this->assertSame($this->s['sari']->id, (int) $t->assigned_to);
        $this->assertSame(0, $t->events()->where('type', TicketEvent::PM_QUEUED)->count());
    }

    public function test_produk_divisi_lain_masuk_antrean_pm(): void
    {
        $t = $this->create($this->s['gudang']);

        $this->assertNull($t->team_group_id);
        $this->assertNull($t->assigned_to);
        $this->assertSame(1, $t->events()->where('type', TicketEvent::PM_QUEUED)->count());
    }

    public function test_proyek_dua_divisi_tetap_lewat_pm(): void
    {
        $this->s['project']->teamGroups()->sync([$this->s['db']->id, $this->s['support']->id]);
        $t = $this->create($this->s['oracle']);

        $this->assertNull($t->team_group_id);
        $this->assertSame(1, $t->events()->where('type', TicketEvent::PM_QUEUED)->count());
    }
}
