<?php

namespace Tests\Feature\Admin;

use App\Models\Branch;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class BranchControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_branches(): void
    {
        $org = Organization::factory()->create();
        $this->getJson("/api/admin/organizations/{$org->id}/branches")->assertStatus(401);
    }

    public function test_index_lists_org_branches(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        Branch::factory()->create(['organization_id' => $org->id, 'name' => 'Cabang A']);

        $this->getJson("/api/admin/organizations/{$org->id}/branches")
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name']]])
            ->assertJsonFragment(['name' => 'Cabang A']);
    }

    public function test_store_creates_branch(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/branches", ['name' => 'Cabang Baru'])
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Cabang Baru');

        $this->assertDatabaseHas('branches', [
            'organization_id' => $org->id,
            'name' => 'Cabang Baru',
        ]);
    }

    public function test_store_requires_name(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/branches", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_show_returns_branch(): void
    {
        $this->actingAsRole('superadmin');
        $branch = Branch::factory()->create(['name' => 'Cabang Show']);

        $this->getJson("/api/admin/branches/{$branch->id}")
            ->assertOk()
            ->assertJsonPath('data.name', 'Cabang Show');
    }

    public function test_update_changes_branch(): void
    {
        $this->actingAsRole('superadmin');
        $branch = Branch::factory()->create(['name' => 'Old Cabang']);

        $this->putJson("/api/admin/branches/{$branch->id}", ['name' => 'New Cabang'])
            ->assertOk()
            ->assertJsonPath('data.name', 'New Cabang');

        $this->assertDatabaseHas('branches', ['id' => $branch->id, 'name' => 'New Cabang']);
    }

    public function test_destroy_deletes_branch(): void
    {
        $this->actingAsRole('superadmin');
        $branch = Branch::factory()->create();

        $this->deleteJson("/api/admin/branches/{$branch->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Branch deleted');

        $this->assertDatabaseMissing('branches', ['id' => $branch->id]);
    }
}
