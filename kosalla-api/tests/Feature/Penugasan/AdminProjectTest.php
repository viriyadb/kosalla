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
}
