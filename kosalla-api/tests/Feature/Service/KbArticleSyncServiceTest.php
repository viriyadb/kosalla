<?php

namespace Tests\Feature\Service;

use App\Models\MasterProduct;
use App\Models\User;
use App\Services\KbArticleSyncService;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class KbArticleSyncServiceTest extends ApiTestCase
{
    private function service(): KbArticleSyncService
    {
        return app(KbArticleSyncService::class);
    }

    /**
     * Build a user_article object accepted by the service, backed by a REAL
     * user_articles row (kb_articles.source_user_article_id has an FK to it).
     */
    private function userArticle(array $overrides = []): object
    {
        $product = MasterProduct::factory()->create();
        $author = $this->userWithRole('custstaff');

        $attrs = array_merge([
            'id' => 9001,
            'organization_id' => \App\Models\Organization::factory()->create()->id,
            'product_id' => $product->id,
            'title' => 'How To Reset Password',
            'body_html' => '<p>Steps here</p>',
            'status' => 'published',
            'created_by' => $author->id,
            'reviewed_at' => null,
            'reviewed_by' => null,
            'published_at' => null,
            'published_by' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ], $overrides);

        DB::table('user_articles')->insert($attrs);

        return (object) $attrs;
    }

    public function test_inserts_new_published_kb_article(): void
    {
        $ua = $this->userArticle(['id' => 5001, 'title' => 'How To Reset Password']);

        $id = $this->service()->upsertFromUserArticle($ua);

        $this->assertDatabaseHas('kb_articles', [
            'id' => $id,
            'source_user_article_id' => 5001,
            'product_id' => $ua->product_id,
            'title' => 'How To Reset Password',
            'slug' => 'how-to-reset-password',
            'status' => 'published',
        ]);
        $this->assertNotNull(DB::table('kb_articles')->where('id', $id)->value('published_at'));
    }

    public function test_upsert_is_idempotent_and_updates_existing_row(): void
    {
        $ua = $this->userArticle(['id' => 5002, 'title' => 'Original Title']);

        $first = $this->service()->upsertFromUserArticle($ua);

        // Same source id, changed content -> same kb row updated in place.
        $ua->title = 'Updated Title';
        $ua->body_html = '<p>new body</p>';
        $second = $this->service()->upsertFromUserArticle($ua);

        $this->assertSame($first, $second);
        $this->assertSame(1, DB::table('kb_articles')->where('source_user_article_id', 5002)->count());
        $this->assertDatabaseHas('kb_articles', [
            'id' => $first,
            'title' => 'Updated Title',
            // slug is preserved on update (was non-empty).
            'slug' => 'original-title',
        ]);
    }

    public function test_generates_unique_slug_on_collision(): void
    {
        $svc = $this->service();

        $svc->upsertFromUserArticle($this->userArticle(['id' => 100, 'title' => 'Reset Guide']));
        $secondId = $svc->upsertFromUserArticle($this->userArticle(['id' => 200, 'title' => 'Reset Guide']));

        // Base slug taken -> falls back to base-{source_user_article_id}.
        $this->assertDatabaseHas('kb_articles', [
            'id' => $secondId,
            'source_user_article_id' => 200,
            'slug' => 'reset-guide-200',
        ]);
    }

    public function test_blank_title_falls_back_to_article_slug(): void
    {
        $id = $this->service()->upsertFromUserArticle($this->userArticle(['id' => 300, 'title' => '']));

        $this->assertDatabaseHas('kb_articles', [
            'id' => $id,
            'slug' => 'article',
        ]);
    }
}
