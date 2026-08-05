<?php

namespace Tests\Feature\Admin;

use App\Models\MasterProduct;
use App\Models\TeamGroup;
use Tests\Feature\ApiTestCase;

class MasterProductControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_master_products(): void
    {
        $this->getJson('/api/admin/master-products')->assertStatus(401);
    }

    public function test_index_returns_paginated_master_products(): void
    {
        $this->actingAsRole('superadmin');

        MasterProduct::factory()->create(['name' => 'Alpha Product']);
        MasterProduct::factory()->create(['name' => 'Beta Product']);

        $this->getJson('/api/admin/master-products')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [['id', 'name', 'product_type', 'is_active']],
                'current_page',
                'total',
            ])
            ->assertJsonFragment(['name' => 'Alpha Product']);
    }

    public function test_store_creates_master_product(): void
    {
        $this->actingAsRole('superadmin');

        $res = $this->postJson('/api/admin/master-products', [
            'name' => 'New Master Product',
            'product_type' => 'hardware',
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('name', 'New Master Product')
            ->assertJsonPath('is_active', true);

        $this->assertDatabaseHas('master_products', [
            'name' => 'New Master Product',
            'product_type' => 'hardware',
        ]);
    }

    public function test_store_with_valid_active_team_group_is_saved(): void
    {
        $this->actingAsRole('superadmin');

        $team = TeamGroup::factory()->create(['is_active' => true]);

        $this->postJson('/api/admin/master-products', [
            'name' => 'Mapped Product',
            'product_type' => 'software',
            'team_group_id' => $team->id,
        ])->assertStatus(201);

        $this->assertDatabaseHas('master_products', [
            'name' => 'Mapped Product',
            'team_group_id' => $team->id,
        ]);
    }

    public function test_store_validation_error_when_name_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/master-products', [
            'product_type' => 'hardware',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_invalid_team_group(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/master-products', [
            'name' => 'Bad Team Product',
            'product_type' => 'hardware',
            'team_group_id' => 999999,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['team_group_id']);
    }

    public function test_update_changes_master_product(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create(['name' => 'Old Name']);

        $this->putJson("/api/admin/master-products/{$product->id}", [
            'name' => 'Updated Name',
        ])->assertOk()
            ->assertJsonPath('name', 'Updated Name');

        $this->assertDatabaseHas('master_products', [
            'id' => $product->id,
            'name' => 'Updated Name',
        ]);
    }

    public function test_destroy_deletes_master_product(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();

        $this->deleteJson("/api/admin/master-products/{$product->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Product deleted');

        $this->assertDatabaseMissing('master_products', ['id' => $product->id]);
    }

    public function test_portal_index_returns_only_active_products_for_viriyastaff(): void
    {
        $this->actingAsRole('viriyastaff');

        MasterProduct::factory()->create(['name' => 'Active Portal Product', 'is_active' => true]);
        MasterProduct::factory()->create(['name' => 'Inactive Portal Product', 'is_active' => false]);

        $this->getJson('/api/portal/master-products')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'product_type']]])
            ->assertJsonFragment(['name' => 'Active Portal Product'])
            ->assertJsonMissing(['name' => 'Inactive Portal Product']);
    }

    public function test_portal_index_forbidden_for_custstaff(): void
    {
        $this->actingAsRole('custstaff');

        $this->getJson('/api/portal/master-products')->assertStatus(403);
    }
}
