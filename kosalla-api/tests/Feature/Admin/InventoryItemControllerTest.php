<?php

namespace Tests\Feature\Admin;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class InventoryItemControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_inventory_items(): void
    {
        $org = Organization::factory()->create();
        $this->getJson("/api/admin/organizations/{$org->id}/inventory-items")->assertStatus(401);
    }

    public function test_index_lists_org_inventory_items(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        InventoryItem::factory()->create(['organization_id' => $org->id, 'name' => 'Item A']);

        $this->getJson("/api/admin/organizations/{$org->id}/inventory-items")
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name']], 'current_page'])
            ->assertJsonFragment(['name' => 'Item A']);
    }

    public function test_store_creates_inventory_item_from_master_product(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $mp = MasterProduct::factory()->create(['name' => 'Router X']);

        $this->postJson("/api/admin/organizations/{$org->id}/inventory-items", [
            'master_product_id' => $mp->id,
        ])->assertStatus(201);

        $this->assertDatabaseHas('inventory_items', [
            'organization_id' => $org->id,
            'master_product_id' => $mp->id,
            'name' => 'Router X',
        ]);
    }

    public function test_store_rejects_duplicate_product_in_org(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $mp = MasterProduct::factory()->create();
        InventoryItem::factory()->create(['organization_id' => $org->id, 'master_product_id' => $mp->id]);

        $this->postJson("/api/admin/organizations/{$org->id}/inventory-items", [
            'master_product_id' => $mp->id,
        ])->assertStatus(422);
    }

    public function test_store_requires_master_product_id(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/inventory-items", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['master_product_id']);
    }

    public function test_show_returns_inventory_item(): void
    {
        $this->actingAsRole('superadmin');
        $item = InventoryItem::factory()->create(['name' => 'Item Show']);

        $this->getJson("/api/admin/inventory-items/{$item->id}")
            ->assertOk()
            ->assertJsonPath('name', 'Item Show');
    }

    public function test_update_changes_is_active(): void
    {
        $this->actingAsRole('superadmin');
        $item = InventoryItem::factory()->create(['is_active' => true]);

        $this->putJson("/api/admin/inventory-items/{$item->id}", ['is_active' => false])
            ->assertOk();

        $this->assertDatabaseHas('inventory_items', ['id' => $item->id, 'is_active' => false]);
    }

    public function test_destroy_deletes_inventory_item(): void
    {
        $this->actingAsRole('superadmin');
        $item = InventoryItem::factory()->create();

        $this->deleteJson("/api/admin/inventory-items/{$item->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Inventory item deleted');

        $this->assertDatabaseMissing('inventory_items', ['id' => $item->id]);
    }
}
