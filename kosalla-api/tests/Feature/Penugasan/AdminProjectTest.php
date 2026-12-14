<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Project;
use App\Models\TeamGroup;
use Tests\Feature\ApiTestCase;

/** Data Proyek diatur Admin Viriya (fitur 12). */
class AdminProjectTest extends ApiTestCase
{
    use PenugasanFixtures;

    private Organization $org;
    private TeamGroup $db;
    private TeamGroup $aplikasi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->org = Organization::factory()->create(['name' => 'PT Sinar Logistik']);
        $this->db = $this->division($this->org, 'Divisi Database');
        $this->aplikasi = $this->division($this->org, 'Divisi Aplikasi');
    }

    private function payload(array $over = []): array
    {
        return array_merge([
            'organization_id' => $this->org->id,
            'name'            => 'Migrasi Data Gudang 2026',
            'pm_user_id'      => $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika'])->id,
            'team_group_ids'  => [$this->db->id, $this->aplikasi->id],
            'is_active'       => true,
        ], $over);
    }

    public function test_superadmin_creates_updates_and_lists_projects(): void
    {
        $this->actingAsRole('superadmin');

        $id = $this->postJson('/api/admin/projects', $this->payload())->assertCreated()->json('data.id');
        $p = Project::findOrFail($id);
        $this->assertSame('Migrasi Data Gudang 2026', $p->name);
        $this->assertEqualsCanonicalizing([$this->db->id, $this->aplikasi->id], $p->teamGroups()->pluck('team_groups.id')->all());

        $this->putJson("/api/admin/projects/{$id}", $this->payload(['name' => 'Migrasi Gudang', 'pm_user_id' => null, 'team_group_ids' => [$this->db->id], 'is_active' => false]))
            ->assertOk();
        $p->refresh();
        $this->assertSame('Migrasi Gudang', $p->name);
        $this->assertNull($p->pm_user_id);
        $this->assertFalse((bool) $p->is_active);
        $this->assertSame([$this->db->id], $p->teamGroups()->pluck('team_groups.id')->all());

        Project::create(['organization_id' => Organization::factory()->create()->id, 'name' => 'Lain', 'is_active' => true]);
        $rows = $this->getJson("/api/admin/projects?organization_id={$this->org->id}")->assertOk()->json('data');
        $this->assertCount(1, $rows);
        $this->assertSame('PT Sinar Logistik', $rows[0]['organization']['name']);
        $this->assertSame('Divisi Database', $rows[0]['team_groups'][0]['name']);
        $this->assertCount(2, $this->getJson('/api/admin/projects')->json('data'));
    }

    public function test_validation_rules(): void
    {
        $this->actingAsRole('superadmin');
        $customer = $this->userWithRole('custstaff');
        $notAttached = TeamGroup::factory()->create(['is_active' => true]);
        $inactive = $this->division($this->org, 'Divisi Lama');
        $inactive->update(['is_active' => false]);

        $this->postJson('/api/admin/projects', $this->payload(['pm_user_id' => $customer->id]))
            ->assertStatus(422)->assertJsonValidationErrors('pm_user_id');
        $gone = $this->userWithRole('viriyastaff', ['deactivated_at' => now()]);
        $this->postJson('/api/admin/projects', $this->payload(['pm_user_id' => $gone->id]))
            ->assertStatus(422)->assertJsonPath('errors.pm_user_id.0', 'Akun ini nonaktif, jadi tidak bisa menjadi PM.');
        $this->postJson('/api/admin/projects', $this->payload(['team_group_ids' => [$notAttached->id]]))
            ->assertStatus(422)->assertJsonValidationErrors('team_group_ids');
        $this->postJson('/api/admin/projects', $this->payload(['team_group_ids' => [$inactive->id]]))
            ->assertStatus(422)->assertJsonValidationErrors('team_group_ids');
        $this->postJson('/api/admin/projects', $this->payload(['team_group_ids' => []]))
            ->assertStatus(422)->assertJsonValidationErrors('team_group_ids');

        $this->postJson('/api/admin/projects', $this->payload())->assertCreated();
        $this->postJson('/api/admin/projects', $this->payload())
            ->assertStatus(422)->assertJsonValidationErrors('name');
        // Nama sama boleh di organisasi lain.
        $other = Organization::factory()->create();
        $this->postJson('/api/admin/projects', $this->payload(['organization_id' => $other->id, 'team_group_ids' => [$this->division($other)->id]]))
            ->assertCreated();
    }

    public function test_only_superadmin(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->getJson('/api/admin/projects')->assertForbidden();
        $this->postJson('/api/admin/projects', $this->payload())->assertForbidden();
    }

    // --- B5 (revisi pasca-E2E): ganti / lepas PM proyek ---

    /** Proyek ber-PM Rina dengan $n tiket antrean (produk milik Divisi Database, anggota Sari). */
    private function queueScene(int $n = 2): array
    {
        \Illuminate\Support\Facades\Notification::fake();
        $rina = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']);
        $sari = $this->member($this->db, 'engineer-staff', ['name' => 'Sari']);
        $project = Project::create(['organization_id' => $this->org->id, 'name' => 'Migrasi', 'pm_user_id' => $rina->id, 'is_active' => true]);
        $project->teamGroups()->sync([$this->db->id]);
        $item = $this->productFor($this->org, $this->db);
        $tickets = collect(range(1, $n))->map(fn () => \App\Models\Ticket::factory()->create([
            'organization_id' => $this->org->id, 'project_id' => $project->id, 'inventory_item_id' => $item->id,
            'team_group_id' => null, 'assigned_to' => null, 'status' => 'open',
        ]));

        return [$project, $rina, $sari, $tickets];
    }

    private function update(Project $p, ?int $pmId)
    {
        $this->actingAsRole('superadmin');

        return $this->putJson("/api/admin/projects/{$p->id}", [
            'organization_id' => $this->org->id, 'name' => $p->name, 'pm_user_id' => $pmId,
            'team_group_ids' => [$this->db->id], 'is_active' => true,
        ]);
    }

    public function test_new_pm_takes_over_the_queue_and_is_notified(): void
    {
        [$p, , , $tickets] = $this->queueScene();
        $budi = $this->userWithRole('viriyastaff', ['name' => 'Budi PM']);

        $this->update($p, $budi->id)->assertOk()->assertJsonPath('moved_tickets', 2);

        foreach ($tickets as $t) {
            $ev = \App\Models\TicketEvent::where('ticket_id', $t->id)->where('type', 'pm_queued')->latest('id')->first();
            $this->assertSame($budi->id, (int) $ev->to_user_id);
            $this->assertSame('PM proyek diganti dari Rina Kartika', $ev->note);
        }
        $this->assertSame(2, $budi->fresh()->notifications()->get()->filter(fn ($n) => ($n->data['kind'] ?? null) === 'pm_queued')->count());
    }

    public function test_removing_the_pm_routes_the_queue_by_product(): void
    {
        [$p, , $sari, $tickets] = $this->queueScene(1);

        $this->update($p, null)->assertOk()->assertJsonPath('moved_tickets', 1);

        $t = $tickets[0]->fresh();
        $this->assertSame($this->db->id, (int) $t->team_group_id);
        $this->assertSame($sari->id, (int) $t->assigned_to);
        $this->assertSame('PM proyek dilepas', \App\Models\TicketEvent::where('ticket_id', $t->id)->where('type', 'distributed')->value('note'));
    }

    public function test_same_pm_changes_nothing(): void
    {
        [$p, $rina] = $this->queueScene();
        $before = \App\Models\TicketEvent::count();

        $this->update($p, $rina->id)->assertOk()->assertJsonPath('moved_tickets', 0);

        $this->assertSame($before, \App\Models\TicketEvent::count());
    }

    public function test_project_list_shows_waiting_count(): void
    {
        [$p] = $this->queueScene(3);
        $this->actingAsRole('superadmin');

        $row = collect($this->getJson('/api/admin/projects')->assertOk()->json('data'))->firstWhere('id', $p->id);
        $this->assertSame(3, $row['waiting_count']);
    }
}
