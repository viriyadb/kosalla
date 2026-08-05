<?php

namespace Tests\Feature\Service;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Services\OwnedMasterProductService;
use Illuminate\Support\Facades\Cache;
use Tests\Feature\ApiTestCase;

class OwnedMasterProductServiceTest extends ApiTestCase
{
    private function service(): OwnedMasterProductService
    {
        return app(OwnedMasterProductService::class);
    }

    public function test_resolves_owned_master_product_ids_case_insensitive_and_trimmed(): void
    {
        $org = Organization::factory()->create();
        $mp = MasterProduct::factory()->create(['name' => 'Acme Router']);

        // Inventory name differs by case + surrounding whitespace; still matches.
        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => '  acme ROUTER ',
            'is_active' => true,
        ]);

        $ids = $this->service()->ownedMasterProductIds($org->id);

        $this->assertEquals([$mp->id], $ids);
    }

    public function test_excludes_inactive_inventory_and_other_orgs(): void
    {
        $org = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $matched = MasterProduct::factory()->create(['name' => 'Owned Product']);
        MasterProduct::factory()->create(['name' => 'Inactive Product']);
        MasterProduct::factory()->create(['name' => 'Other Org Product']);

        // Active, correct org -> included.
        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Owned Product',
            'is_active' => true,
        ]);
        // Inactive -> excluded.
        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Inactive Product',
            'is_active' => false,
        ]);
        // Belongs to a different org -> excluded.
        InventoryItem::factory()->create([
            'organization_id' => $otherOrg->id,
            'name' => 'Other Org Product',
            'is_active' => true,
        ]);

        $ids = $this->service()->ownedMasterProductIds($org->id);

        $this->assertEquals([$matched->id], $ids);
    }

    public function test_result_is_cached_and_forget_invalidates(): void
    {
        $org = Organization::factory()->create();
        $mp = MasterProduct::factory()->create(['name' => 'Cached Product']);
        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name' => 'Cached Product',
            'is_active' => true,
        ]);

        $svc = $this->service();

        // First resolution populates memo + cross-request cache.
        $this->assertEquals([$mp->id], $svc->ownedMasterProductIds($org->id));
        $this->assertTrue(Cache::has("owned_mpids:{$org->id}"));

        // Underlying data changes, but a fresh instance still reads the cache.
        InventoryItem::where('organization_id', $org->id)->update(['is_active' => false]);
        $this->assertEquals([$mp->id], app(OwnedMasterProductService::class)->ownedMasterProductIds($org->id));

        // Invalidation clears both memo and cache; next read reflects new state.
        $svc->forget($org->id);
        $this->assertFalse(Cache::has("owned_mpids:{$org->id}"));
        $this->assertEquals([], app(OwnedMasterProductService::class)->ownedMasterProductIds($org->id));
    }

    public function test_returns_empty_when_org_owns_nothing(): void
    {
        $org = Organization::factory()->create();
        MasterProduct::factory()->create(['name' => 'Unowned']);

        $this->assertEquals([], $this->service()->ownedMasterProductIds($org->id));
    }
}
