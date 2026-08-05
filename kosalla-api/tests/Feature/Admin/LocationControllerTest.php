<?php

namespace Tests\Feature\Admin;

use App\Models\Location;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class LocationControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_locations(): void
    {
        $org = Organization::factory()->create();
        $this->getJson("/api/admin/organizations/{$org->id}/locations")->assertStatus(401);
    }

    public function test_index_lists_org_locations_paginated(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        Location::factory()->create(['organization_id' => $org->id, 'name' => 'HQ']);

        $this->getJson("/api/admin/organizations/{$org->id}/locations")
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'code']], 'current_page', 'total'])
            ->assertJsonFragment(['name' => 'HQ']);
    }

    public function test_store_creates_location_with_auto_code(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/locations", ['name' => 'Main Office'])
            ->assertStatus(201)
            ->assertJsonPath('name', 'Main Office');

        $this->assertDatabaseHas('locations', [
            'organization_id' => $org->id,
            'name' => 'Main Office',
            'code' => 'main-office',
        ]);
    }

    public function test_store_requires_name(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/locations", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_show_returns_location(): void
    {
        $this->actingAsRole('superadmin');
        $loc = Location::factory()->create(['name' => 'Warehouse']);

        $this->getJson("/api/admin/locations/{$loc->id}")
            ->assertOk()
            ->assertJsonPath('name', 'Warehouse');
    }

    public function test_update_changes_location(): void
    {
        $this->actingAsRole('superadmin');
        $loc = Location::factory()->create(['name' => 'Old Loc']);

        $this->putJson("/api/admin/locations/{$loc->id}", ['name' => 'New Loc'])
            ->assertOk()
            ->assertJsonPath('name', 'New Loc');

        $this->assertDatabaseHas('locations', ['id' => $loc->id, 'name' => 'New Loc']);
    }

    public function test_destroy_deletes_location(): void
    {
        $this->actingAsRole('superadmin');
        $loc = Location::factory()->create();

        $this->deleteJson("/api/admin/locations/{$loc->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Location deleted');

        $this->assertDatabaseMissing('locations', ['id' => $loc->id]);
    }
}
