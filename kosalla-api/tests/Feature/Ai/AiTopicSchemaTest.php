<?php

namespace Tests\Feature\Ai;

use App\Models\AiTopic;
use App\Models\MasterProduct;
use App\Models\Organization;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

/** G4 tahap 5 Task 1: tabel topik masalah. */
class AiTopicSchemaTest extends ApiTestCase
{
    public function test_topic_defaults_and_casts(): void
    {
        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create();

        $t = AiTopic::create([
            'recap_date' => '2026-12-16',
            'organization_id' => $org->id,
            'master_product_id' => $product->id,
            'label' => 'Tablespace penuh',
            'approx_count' => 3,
            'ticket_ids' => [5, 7, 9],
        ])->fresh();

        $this->assertSame('2026-12-16', $t->recap_date->toDateString());
        $this->assertSame([5, 7, 9], $t->ticket_ids);
        $this->assertNull($t->user_article_id);
        $this->assertNotNull($t->created_at);
        $this->assertSame($product->id, $t->product->id);
    }

    public function test_deleting_user_article_nulls_link(): void
    {
        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create();
        $author = $this->userWithRole('superadmin');
        $articleId = DB::table('user_articles')->insertGetId([
            'product_id' => $product->id, 'title' => 'A', 'body_html' => '<p>A</p>', 'status' => 'draft',
            'created_by' => $author->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $t = AiTopic::create([
            'recap_date' => '2026-12-16', 'organization_id' => $org->id, 'label' => 'X',
            'approx_count' => 2, 'ticket_ids' => [1, 2], 'user_article_id' => $articleId,
        ]);

        DB::table('user_articles')->where('id', $articleId)->delete();

        $this->assertNull($t->fresh()->user_article_id);
    }
}
