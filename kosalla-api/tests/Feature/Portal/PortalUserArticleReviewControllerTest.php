<?php

namespace Tests\Feature\Portal;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalUserArticleReviewControllerTest extends ApiTestCase
{
    /**
     * Insert a user_articles row in "review" state, authored by $author.
     * queue() inner-joins organizations/master_products/users(created_by),
     * so all FKs must be valid.
     */
    private function makeReviewArticle(int $orgId, int $productId, int $author, array $overrides = []): int
    {
        $now = now();

        return DB::table('user_articles')->insertGetId(array_merge([
            'organization_id' => $orgId,
            'product_id'      => $productId,
            'title'           => 'Article In Review',
            'body_html'       => '<p>review body</p>',
            'status'          => 'review',
            'reviewer_id'     => null,
            'submitted_at'    => $now,
            'reviewed_at'     => null,
            'reviewed_by'     => null,
            'created_by'      => $author,
            'updated_by'      => $author,
            'created_at'      => $now,
            'updated_at'      => $now,
        ], $overrides));
    }

    public function test_guest_cannot_access_review_queue(): void
    {
        $this->getJson('/api/portal/user-articles/review/queue')->assertStatus(401);
    }

    public function test_queue_forbidden_without_can_review(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_review'      => false,
        ]);

        $this->getJson('/api/portal/user-articles/review/queue')->assertStatus(403);
    }

    public function test_queue_returns_review_articles(): void
    {
        $org = Organization::factory()->create();
        $reviewer = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_review'      => true,
        ]);

        $author = User::factory()->create(['organization_id' => $org->id]);
        $product = MasterProduct::factory()->create(['name' => 'Review Queue Product']);
        $id = $this->makeReviewArticle($org->id, $product->id, $author->id, ['title' => 'Queued Article']);

        $this->getJson('/api/portal/user-articles/review/queue')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.title', 'Queued Article');
    }

    public function test_approve_marks_article_reviewed(): void
    {
        $org = Organization::factory()->create();
        $reviewer = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_review'      => true,
        ]);

        $author = User::factory()->create(['organization_id' => $org->id]);
        $product = MasterProduct::factory()->create(['name' => 'Approve Product']);
        $id = $this->makeReviewArticle($org->id, $product->id, $author->id);

        $this->postJson("/api/portal/user-articles/review/{$id}/approve")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'id'          => $id,
            'reviewed_by' => $reviewer->id,
            'reviewer_id' => $reviewer->id,
        ]);
    }

    public function test_reject_marks_article_rejected(): void
    {
        $org = Organization::factory()->create();
        $reviewer = $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_review'      => true,
        ]);

        $author = User::factory()->create(['organization_id' => $org->id]);
        $product = MasterProduct::factory()->create(['name' => 'Reject Product']);
        $id = $this->makeReviewArticle($org->id, $product->id, $author->id);

        $this->postJson("/api/portal/user-articles/review/{$id}/reject", [
            'reason' => 'Not accurate enough',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_articles', [
            'id'              => $id,
            'status'          => 'rejected',
            'rejected_by'     => $reviewer->id,
            'rejected_reason' => 'Not accurate enough',
        ]);
    }

    public function test_reject_requires_reason(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('viriyastaff', [
            'organization_id' => $org->id,
            'can_review'      => true,
        ]);

        $author = User::factory()->create(['organization_id' => $org->id]);
        $product = MasterProduct::factory()->create(['name' => 'Reject NoReason Product']);
        $id = $this->makeReviewArticle($org->id, $product->id, $author->id);

        $this->postJson("/api/portal/user-articles/review/{$id}/reject", [])
            ->assertStatus(422);
    }
}
