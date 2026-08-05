<?php

namespace Tests\Feature\Portal;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalKbControllerTest extends ApiTestCase
{
    /**
     * Give an org ownership of a product. Ownership is resolved by matching
     * inventory_items.name <-> master_products.name (case-insensitive/trim).
     */
    private function ownedProduct(Organization $org, string $name = 'Owned KB Product'): MasterProduct
    {
        $product = MasterProduct::factory()->create(['name' => $name]);

        InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'name'            => $name,
            'is_active'       => true,
        ]);

        return $product;
    }

    /**
     * Insert a published kb_articles row (no Eloquent model/factory for it).
     * created_by is a NOT NULL FK to users, slug is unique.
     */
    private function makeKbArticle(int $productId, array $overrides = []): int
    {
        $author = User::factory()->create();
        $now = now();
        $slug = $overrides['slug'] ?? ('kb-' . uniqid());

        return DB::table('kb_articles')->insertGetId(array_merge([
            'product_id'         => $productId,
            'title'              => 'KB Article Title',
            'slug'               => $slug,
            'body_html'          => '<p>KB body</p>',
            'applies_to_version' => null,
            'status'             => 'published',
            'reviewed_at'        => null,
            'published_at'       => $now,
            'created_by'         => $author->id,
            'reviewed_by'        => null,
            'published_by'       => $author->id,
            'created_at'         => $now,
            'updated_at'         => $now,
        ], $overrides));
    }

    public function test_guest_cannot_list_kb_articles(): void
    {
        $this->getJson('/api/portal/kb/articles')->assertStatus(401);
    }

    public function test_guest_cannot_show_kb_article(): void
    {
        $this->getJson('/api/portal/kb/articles/some-slug')->assertStatus(401);
    }

    public function test_index_returns_published_articles_for_owned_product(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $product = $this->ownedProduct($org);
        $this->makeKbArticle($product->id, [
            'title' => 'Visible KB Article',
            'slug'  => 'visible-kb-article',
        ]);

        $this->getJson('/api/portal/kb/articles')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.title', 'Visible KB Article')
            ->assertJsonPath('data.0.slug', 'visible-kb-article');
    }

    public function test_index_returns_empty_when_org_owns_no_products(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Article exists but org owns no matching inventory item.
        $product = MasterProduct::factory()->create(['name' => 'Unowned Product']);
        $this->makeKbArticle($product->id, ['slug' => 'unowned-kb-article']);

        $this->getJson('/api/portal/kb/articles')
            ->assertOk()
            ->assertJsonPath('total', 0)
            ->assertJsonPath('data', []);
    }

    public function test_show_returns_article_by_slug(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $product = $this->ownedProduct($org);
        $this->makeKbArticle($product->id, [
            'title' => 'Detail KB Article',
            'slug'  => 'detail-kb-article',
        ]);

        $this->getJson('/api/portal/kb/articles/detail-kb-article')
            ->assertOk()
            ->assertJsonPath('slug', 'detail-kb-article')
            ->assertJsonPath('title', 'Detail KB Article')
            ->assertJsonPath('body_html', '<p>KB body</p>');
    }

    public function test_show_missing_slug_returns_404(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->ownedProduct($org);

        $this->getJson('/api/portal/kb/articles/does-not-exist')
            ->assertStatus(404);
    }

    public function test_show_forbidden_when_product_not_owned(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // published article but org does not own the product
        $product = MasterProduct::factory()->create(['name' => 'Not Owned Show']);
        $this->makeKbArticle($product->id, ['slug' => 'forbidden-kb-article']);

        $this->getJson('/api/portal/kb/articles/forbidden-kb-article')
            ->assertStatus(403);
    }

    public function test_export_pdf_returns_pdf_for_owned_product(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $product = $this->ownedProduct($org);
        $this->makeKbArticle($product->id, [
            'title' => 'Export KB Article',
            'slug'  => 'export-kb-article',
        ]);

        $response = $this->get('/api/portal/kb/articles/export-kb-article/export-pdf');

        $response->assertOk();
        $this->assertStringContainsString(
            'application/pdf',
            (string) $response->headers->get('content-type')
        );
    }

    public function test_export_pdf_missing_slug_returns_404(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->ownedProduct($org);

        $this->getJson('/api/portal/kb/articles/missing/export-pdf')
            ->assertStatus(404);
    }
}
