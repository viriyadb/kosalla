<?php

namespace Tests\Feature\Portal;

use App\Models\Contract;
use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalAnnouncementControllerTest extends ApiTestCase
{
    /**
     * Insert a published kb_announcements row (no model/factory exists for it).
     */
    private function makeAnnouncement(array $overrides = []): int
    {
        $creator = User::factory()->create();
        $now = now();

        return DB::table('kb_announcements')->insertGetId(array_merge([
            'scope'        => 'global',
            'product_id'   => null,
            'title'        => 'Portal Announcement',
            'body_html'    => '<p>Portal body</p>',
            'status'       => 'published',
            'starts_at'    => null,
            'ends_at'      => null,
            'reviewed_at'  => null,
            'published_at' => $now,
            'reviewed_by'  => null,
            'published_by' => $creator->id,
            'created_by'   => $creator->id,
            'created_at'   => $now,
            'updated_at'   => $now,
        ], $overrides));
    }

    private function activeContractFor(Organization $org): Contract
    {
        return Contract::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'active',
            'start_date'      => now()->subMonth()->format('Y-m-d'),
            'end_date'        => now()->addMonth()->format('Y-m-d'),
        ]);
    }

    public function test_guest_cannot_list_portal_announcements(): void
    {
        $this->getJson('/api/portal/announcements')->assertStatus(401);
    }

    public function test_index_returns_global_announcement_for_custstaff(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->activeContractFor($org);

        $this->makeAnnouncement(['title' => 'Visible Global Announcement']);

        $this->getJson('/api/portal/announcements')
            ->assertOk()
            ->assertJsonPath('contract.active', true)
            ->assertJsonPath('data.data.0.title', 'Visible Global Announcement');
    }

    public function test_index_returns_inactive_contract_and_empty_data_without_contract(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->makeAnnouncement(['title' => 'Hidden Without Contract']);

        $this->getJson('/api/portal/announcements')
            ->assertOk()
            ->assertJsonPath('contract.active', false)
            ->assertJsonPath('data', []);
    }

    public function test_index_shows_product_announcement_when_org_owns_product(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->activeContractFor($org);

        $product = MasterProduct::factory()->create(['name' => 'Owned Product X']);
        // Ownership resolved by matching inventory_items.name <-> master_products.name.
        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name'            => 'Owned Product X',
            'is_active'       => true,
        ]);

        $this->makeAnnouncement([
            'title'      => 'Product Scoped Visible',
            'scope'      => 'product',
            'product_id' => $product->id,
        ]);

        $this->getJson('/api/portal/announcements')
            ->assertOk()
            ->assertJsonPath('contract.active', true)
            ->assertJsonFragment(['title' => 'Product Scoped Visible']);
    }

    public function test_index_hides_product_announcement_when_org_does_not_own_product(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->activeContractFor($org);

        $product = MasterProduct::factory()->create(['name' => 'Not Owned Product']);

        $this->makeAnnouncement([
            'title'      => 'Product Scoped Hidden',
            'scope'      => 'product',
            'product_id' => $product->id,
        ]);

        $this->getJson('/api/portal/announcements')
            ->assertOk()
            ->assertJsonPath('contract.active', true)
            ->assertJsonMissing(['title' => 'Product Scoped Hidden']);
    }
}
