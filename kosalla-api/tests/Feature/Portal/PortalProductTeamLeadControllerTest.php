<?php

namespace Tests\Feature\Portal;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use Tests\Feature\ApiTestCase;

class PortalProductTeamLeadControllerTest extends ApiTestCase
{
    public function test_guest_cannot_resolve_product_team_lead(): void
    {
        $this->getJson('/api/portal/product-team-lead?inventory_item_id=1')->assertStatus(401);
    }

    public function test_show_resolves_team_and_lead_for_owned_product(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Team PIC of the product, attached to the org.
        $team = TeamGroup::factory()->create(['name' => 'PIC Team', 'is_active' => true]);
        $org->teamGroups()->attach($team->id);

        $lead = User::factory()->create(['name' => 'Product Lead', 'email' => 'plead@example.com']);
        $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        $product = MasterProduct::factory()->create(['team_group_id' => $team->id]);
        $item = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'master_product_id' => $product->id,
        ]);

        $this->getJson('/api/portal/product-team-lead?inventory_item_id=' . $item->id)
            ->assertOk()
            ->assertJsonPath('data.team_group_id', $team->id)
            ->assertJsonPath('data.team_group_name', 'PIC Team')
            ->assertJsonPath('data.lead.id', $lead->id)
            ->assertJsonPath('data.lead.name', 'Product Lead')
            ->assertJsonPath('data.lead.email', 'plead@example.com');
    }

    public function test_show_returns_null_when_inventory_item_id_missing(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson('/api/portal/product-team-lead')
            ->assertOk()
            ->assertExactJson(['data' => null]);
    }

    public function test_show_returns_null_when_team_not_attached_to_org(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Team exists but is NOT attached to the org.
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $product = MasterProduct::factory()->create(['team_group_id' => $team->id]);
        $item = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'master_product_id' => $product->id,
        ]);

        $this->getJson('/api/portal/product-team-lead?inventory_item_id=' . $item->id)
            ->assertOk()
            ->assertExactJson(['data' => null]);
    }
}
