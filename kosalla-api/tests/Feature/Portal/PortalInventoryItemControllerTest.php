<?php

namespace Tests\Feature\Portal;

use App\Models\InventoryItem;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class PortalInventoryItemControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_inventory_items(): void
    {
        $this->getJson('/api/portal/inventory-items')->assertStatus(401);
    }

    public function test_index_returns_only_the_users_organization_items(): void
    {
        $org = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $mine = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Alpha Item',
        ]);
        $theirs = InventoryItem::factory()->create([
            'organization_id' => $otherOrg->id,
            'name' => 'Beta Item',
        ]);

        $this->getJson('/api/portal/inventory-items')
            ->assertOk()
            ->assertJsonFragment(['id' => $mine->id, 'name' => 'Alpha Item'])
            ->assertJsonMissing(['id' => $theirs->id])
            ->assertJsonCount(1, 'data');
    }

    public function test_index_returns_422_when_user_has_no_organization(): void
    {
        $this->actingAsRole('custstaff', ['organization_id' => null]);

        $this->getJson('/api/portal/inventory-items')
            ->assertStatus(422)
            ->assertJsonPath('message', 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.');
    }

    public function test_index_can_filter_by_active_flag(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $active = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Active Item',
            'is_active' => true,
        ]);
        $inactive = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Inactive Item',
            'is_active' => false,
        ]);

        $this->getJson('/api/portal/inventory-items?active=1')
            ->assertOk()
            ->assertJsonFragment(['id' => $active->id])
            ->assertJsonMissing(['id' => $inactive->id])
            ->assertJsonCount(1, 'data');
    }
}
