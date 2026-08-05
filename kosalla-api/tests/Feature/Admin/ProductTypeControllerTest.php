<?php

namespace Tests\Feature\Admin;

use App\Models\Organization;
use App\Models\ProductType;
use Tests\Feature\ApiTestCase;

class ProductTypeControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_product_types(): void
    {
        $this->getJson('/api/admin/product-types')->assertStatus(401);
    }

    public function test_index_returns_paginated_product_types(): void
    {
        $this->actingAsRole('superadmin');

        ProductType::factory()->create(['name' => 'Alpha Type']);
        ProductType::factory()->create(['name' => 'Beta Type']);

        $this->getJson('/api/admin/product-types')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [['id', 'name', 'code', 'organization_id', 'organization']],
                'current_page',
                'total',
            ])
            ->assertJsonFragment(['name' => 'Alpha Type']);
    }

    public function test_index_can_filter_by_organization_id(): void
    {
        $this->actingAsRole('superadmin');

        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();

        ProductType::factory()->create(['organization_id' => $orgA->id, 'name' => 'In Org A']);
        ProductType::factory()->create(['organization_id' => $orgB->id, 'name' => 'In Org B']);

        $this->getJson('/api/admin/product-types?organization_id=' . $orgA->id)
            ->assertOk()
            ->assertJsonFragment(['name' => 'In Org A'])
            ->assertJsonMissing(['name' => 'In Org B']);
    }

    /**
     * StoreProductTypeRequest::authorize() returns false, so authorization
     * fails (403) before validation/controller logic ever runs — even with a
     * fully valid payload. See test-suite report note.
     */
    public function test_store_is_forbidden_because_request_denies_authorization(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();

        $this->postJson('/api/admin/product-types', [
            'organization_id' => $org->id,
            'name' => 'New Product Type',
            'code' => 'PT-NEW-1',
            'is_active' => true,
        ])->assertStatus(403);

        $this->assertDatabaseMissing('product_types', ['code' => 'PT-NEW-1']);
    }

    public function test_store_invalid_payload_still_forbidden_before_validation(): void
    {
        $this->actingAsRole('superadmin');

        // Missing required fields would normally 422, but authorize()=false wins → 403.
        $this->postJson('/api/admin/product-types', [])
            ->assertStatus(403);
    }

    public function test_show_returns_product_type_with_organization(): void
    {
        $this->actingAsRole('superadmin');

        $pt = ProductType::factory()->create(['name' => 'Shown Type']);

        $this->getJson('/api/admin/product-types/' . $pt->id)
            ->assertOk()
            ->assertJsonPath('id', $pt->id)
            ->assertJsonPath('name', 'Shown Type')
            ->assertJsonStructure(['id', 'name', 'code', 'organization_id', 'organization']);
    }

    /**
     * UpdateProductTypeRequest::authorize() returns false → 403 before the
     * controller update logic runs.
     */
    public function test_update_is_forbidden_because_request_denies_authorization(): void
    {
        $this->actingAsRole('superadmin');

        $pt = ProductType::factory()->create(['name' => 'Old Name']);

        $this->putJson('/api/admin/product-types/' . $pt->id, [
            'name' => 'Updated Name',
        ])->assertStatus(403);

        $this->assertDatabaseHas('product_types', [
            'id' => $pt->id,
            'name' => 'Old Name',
        ]);
    }

    public function test_destroy_soft_deletes_product_type(): void
    {
        $this->actingAsRole('superadmin');

        $pt = ProductType::factory()->create();

        $this->deleteJson('/api/admin/product-types/' . $pt->id)
            ->assertOk()
            ->assertJsonPath('message', 'Product type deleted');

        $this->assertSoftDeleted('product_types', ['id' => $pt->id]);
    }
}
