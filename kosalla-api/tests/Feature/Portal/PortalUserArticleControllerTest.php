<?php

namespace Tests\Feature\Portal;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalUserArticleControllerTest extends ApiTestCase
{
    /**
     * Insert a user_articles row directly (DB::table, no Eloquent model).
     * Required NOT NULL cols: organization_id, product_id, title, body_html,
     * status (default draft), created_by.
     */
    private function makeUserArticle(int $orgId, int $productId, int $createdBy, array $overrides = []): int
    {
        $now = now();

        return DB::table('user_articles')->insertGetId(array_merge([
            'organization_id' => $orgId,
            'product_id'      => $productId,
            'title'           => 'Draft Article',
            'body_html'       => '<p>draft body</p>',
            'status'          => 'draft',
            'created_by'      => $createdBy,
            'updated_by'      => $createdBy,
            'created_at'      => $now,
            'updated_at'      => $now,
        ], $overrides));
    }

    public function test_guest_cannot_list_user_articles(): void
    {
        $this->getJson('/api/portal/user-articles')->assertStatus(401);
    }

    public function test_index_mine_returns_own_articles(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Index']);
        $this->makeUserArticle($org->id, $product->id, $user->id, ['title' => 'My Draft One']);

        $this->getJson('/api/portal/user-articles?mine=1')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.title', 'My Draft One');
    }

    public function test_store_creates_article_for_internal_creator(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Store']);

        $this->postJson('/api/portal/user-articles', [
            'product_id' => $product->id,
            'title'      => 'Newly Created Article',
            'body_html'  => '<p>content</p>',
        ])
            ->assertStatus(201)
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'organization_id' => $org->id,
            'product_id'      => $product->id,
            'title'           => 'Newly Created Article',
            'status'          => 'draft',
        ]);
    }

    public function test_store_forbidden_without_can_create(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => false,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product NoCreate']);

        $this->postJson('/api/portal/user-articles', [
            'product_id' => $product->id,
            'title'      => 'Blocked',
            'body_html'  => '<p>x</p>',
        ])->assertStatus(403);
    }

    public function test_show_returns_own_article(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Show']);
        $id = $this->makeUserArticle($org->id, $product->id, $user->id, ['title' => 'Show Me']);

        $this->getJson("/api/portal/user-articles/{$id}")
            ->assertOk()
            ->assertJsonPath('id', $id)
            ->assertJsonPath('title', 'Show Me');
    }

    public function test_update_edits_own_draft(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Update']);
        $id = $this->makeUserArticle($org->id, $product->id, $user->id, ['title' => 'Before']);

        $this->putJson("/api/portal/user-articles/{$id}", [
            'title'     => 'After Edit',
            'body_html' => '<p>updated</p>',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'id'    => $id,
            'title' => 'After Edit',
        ]);
    }

    public function test_destroy_deletes_own_draft(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Destroy']);
        $id = $this->makeUserArticle($org->id, $product->id, $user->id);

        $this->deleteJson("/api/portal/user-articles/{$id}")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseMissing('user_articles', ['id' => $id]);
    }

    public function test_submit_review_moves_draft_to_review(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
        ]);

        // An eligible internal reviewer (different from author) must exist.
        $this->userWithRole('viriyastaff', ['can_review' => true]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Submit']);
        $id = $this->makeUserArticle($org->id, $product->id, $user->id);

        $this->postJson("/api/portal/user-articles/{$id}/submit-review")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'id'     => $id,
            'status' => 'review',
        ]);
    }

    public function test_publish_full_access_author_publishes_draft(): void
    {
        $org = Organization::factory()->create();
        // Full-access internal user: can review + publish, publishes own draft.
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_create'      => true,
            'can_review'      => true,
            'can_publish'     => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product Publish']);
        $id = $this->makeUserArticle($org->id, $product->id, $user->id, ['title' => 'To Publish']);

        $this->postJson("/api/portal/user-articles/{$id}/publish")
            ->assertOk()
            ->assertJsonPath('message', 'OK')
            ->assertJsonPath('kb_synced', true);

        $this->assertDatabaseHas('user_articles', [
            'id'     => $id,
            'status' => 'published',
        ]);
        // publish() syncs into kb_articles.
        $this->assertDatabaseHas('kb_articles', [
            'source_user_article_id' => $id,
            'status'                 => 'published',
        ]);
    }

    public function test_update_published_edits_published_article(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_publish'     => true,
        ]);

        $product = MasterProduct::factory()->create(['name' => 'UA Product UpdatePublished']);
        $now = now();
        $id = $this->makeUserArticle($org->id, $product->id, $user->id, [
            'title'        => 'Published Original',
            'status'       => 'published',
            'published_at' => $now,
            'published_by' => $user->id,
        ]);

        // Simulasikan hasil publish() sebelumnya: kb_articles row sudah ada
        // (updatePublished mempertahankan slug & meng-UPDATE row ini).
        DB::table('kb_articles')->insert([
            'source_user_article_id' => $id,
            'product_id'   => $product->id,
            'title'        => 'Published Original',
            'slug'         => 'published-original',
            'body_html'    => '<p>original</p>',
            'status'       => 'published',
            'published_at' => $now,
            'published_by' => $user->id,
            'created_by'   => $user->id,
            'created_at'   => $now,
            'updated_at'   => $now,
        ]);

        $this->putJson("/api/portal/user-articles/{$id}/published", [
            'title'     => 'Published Edited',
            'body_html' => '<p>edited published</p>',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'id'    => $id,
            'title' => 'Published Edited',
        ]);
        // updateKbPreserveSlug upserts the kb row.
        $this->assertDatabaseHas('kb_articles', [
            'source_user_article_id' => $id,
            'title'                  => 'Published Edited',
        ]);
    }
}
