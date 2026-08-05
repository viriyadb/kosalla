<?php

namespace Tests\Feature\Admin;

use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class OrganizationControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_organizations(): void
    {
        $this->getJson('/api/admin/organizations')->assertStatus(401);
    }

    public function test_index_lists_organizations(): void
    {
        $this->actingAsRole('superadmin');
        Organization::factory()->create(['name' => 'Acme Corp']);

        $this->getJson('/api/admin/organizations')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'slug']]])
            ->assertJsonFragment(['name' => 'Acme Corp']);
    }

    public function test_store_creates_organization_with_slug(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/organizations', ['name' => 'New Org'])
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'New Org')
            ->assertJsonPath('data.is_active', true);

        $this->assertDatabaseHas('organizations', ['name' => 'New Org', 'slug' => 'new-org']);
    }

    public function test_store_requires_name(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/organizations', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_update_changes_name_and_slug(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create(['name' => 'Old']);

        $this->putJson("/api/admin/organizations/{$org->id}", ['name' => 'Renamed Org'])
            ->assertOk()
            ->assertJsonPath('data.name', 'Renamed Org');

        $this->assertDatabaseHas('organizations', ['id' => $org->id, 'slug' => 'renamed-org']);
    }

    public function test_destroy_hard_deletes_organization(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->deleteJson("/api/admin/organizations/{$org->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Organization deleted permanently (hard delete)');

        $this->assertDatabaseMissing('organizations', ['id' => $org->id]);
    }

    public function test_trash_lists_soft_deleted(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create(['name' => 'Trashed Org']);
        $org->delete(); // soft delete (model SoftDeletes)

        $this->getJson('/api/admin/organizations/trash')
            ->assertOk()
            ->assertJsonFragment(['name' => 'Trashed Org']);
    }

    public function test_restore_brings_back_soft_deleted(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $org->delete();

        $this->postJson("/api/admin/organizations/{$org->id}/restore")
            ->assertOk()
            ->assertJsonPath('data.id', $org->id);

        $this->assertDatabaseHas('organizations', ['id' => $org->id, 'deleted_at' => null]);
    }

    public function test_force_delete_purges_trashed(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $org->delete();

        $this->deleteJson("/api/admin/organizations/{$org->id}/force")
            ->assertOk()
            ->assertJsonPath('message', 'Force deleted (purged)');

        $this->assertDatabaseMissing('organizations', ['id' => $org->id]);
    }
}
