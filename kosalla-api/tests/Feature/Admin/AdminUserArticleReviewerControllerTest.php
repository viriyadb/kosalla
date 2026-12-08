<?php

namespace Tests\Feature\Admin;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class AdminUserArticleReviewerControllerTest extends ApiTestCase
{
    /** Helper: insert a reviewer assignment row directly (no factory/model exists). */
    private function makeAssignment(?int $orgId, int $productId, int $reviewerUserId): int
    {
        return (int) DB::table('user_article_reviewer_assignments')->insertGetId([
            'organization_id' => $orgId,
            'product_id' => $productId,
            'reviewer_user_id' => $reviewerUserId,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_guest_cannot_list_reviewers(): void
    {
        $this->getJson('/api/admin/user-article-reviewers')->assertStatus(401);
    }

    public function test_guest_cannot_store_reviewer(): void
    {
        $this->postJson('/api/admin/user-article-reviewers', [])->assertStatus(401);
    }

    public function test_index_returns_reviewer_assignments(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create(['name' => 'Reviewed Product']);
        $reviewer = User::factory()->create(['email' => 'reviewer@example.test']);

        $this->makeAssignment($org->id, $product->id, $reviewer->id);

        $this->getJson('/api/admin/user-article-reviewers')
            ->assertOk()
            ->assertJsonFragment([
                'product_id' => $product->id,
                'reviewer_user_id' => $reviewer->id,
                'reviewer_email' => 'reviewer@example.test',
                'product_name' => 'Reviewed Product',
            ]);
    }

    public function test_store_creates_assignment_with_reviewer_user_id(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create();
        $reviewer = User::factory()->create();

        $this->postJson('/api/admin/user-article-reviewers', [
            'organization_id' => $org->id,
            'product_id' => $product->id,
            'reviewer_user_id' => $reviewer->id,
        ])->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_article_reviewer_assignments', [
            'organization_id' => $org->id,
            'product_id' => $product->id,
            'reviewer_user_id' => $reviewer->id,
        ]);
    }

    public function test_store_resolves_reviewer_by_email(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();
        $reviewer = User::factory()->create(['email' => 'by-email@example.test']);

        $this->postJson('/api/admin/user-article-reviewers', [
            'product_id' => $product->id,
            'reviewer_email' => 'by-email@example.test',
        ])->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_article_reviewer_assignments', [
            'organization_id' => null,
            'product_id' => $product->id,
            'reviewer_user_id' => $reviewer->id,
        ]);
    }

    public function test_store_upserts_on_same_org_and_product(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create();
        $first = User::factory()->create();
        $second = User::factory()->create();

        $this->makeAssignment($org->id, $product->id, $first->id);

        $this->postJson('/api/admin/user-article-reviewers', [
            'organization_id' => $org->id,
            'product_id' => $product->id,
            'reviewer_user_id' => $second->id,
        ])->assertOk();

        // Still a single row, now pointing at the second reviewer.
        $this->assertDatabaseHas('user_article_reviewer_assignments', [
            'organization_id' => $org->id,
            'product_id' => $product->id,
            'reviewer_user_id' => $second->id,
        ]);
        $this->assertSame(1, DB::table('user_article_reviewer_assignments')
            ->where('organization_id', $org->id)
            ->where('product_id', $product->id)
            ->count());
    }

    public function test_store_validation_error_when_product_missing(): void
    {
        $this->actingAsRole('superadmin');

        $reviewer = User::factory()->create();

        $this->postJson('/api/admin/user-article-reviewers', [
            'reviewer_user_id' => $reviewer->id,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['product_id']);
    }

    public function test_store_error_when_no_reviewer_identifier_given(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();

        $this->postJson('/api/admin/user-article-reviewers', [
            'product_id' => $product->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'reviewer_user_id atau reviewer_email wajib diisi');
    }

    public function test_store_error_when_reviewer_email_not_found(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();

        $this->postJson('/api/admin/user-article-reviewers', [
            'product_id' => $product->id,
            'reviewer_email' => 'missing@example.test',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Email reviewer belum terdaftar sebagai pengguna.');
    }

    public function test_update_changes_reviewer(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $product = MasterProduct::factory()->create();
        $original = User::factory()->create();
        $replacement = User::factory()->create();

        $id = $this->makeAssignment($org->id, $product->id, $original->id);

        $this->putJson("/api/admin/user-article-reviewers/{$id}", [
            'reviewer_user_id' => $replacement->id,
        ])->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('user_article_reviewer_assignments', [
            'id' => $id,
            'reviewer_user_id' => $replacement->id,
        ]);
    }

    public function test_update_returns_404_for_missing_assignment(): void
    {
        $this->actingAsRole('superadmin');

        $reviewer = User::factory()->create();

        $this->putJson('/api/admin/user-article-reviewers/999999', [
            'reviewer_user_id' => $reviewer->id,
        ])->assertStatus(404);
    }

    public function test_destroy_deletes_assignment(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();
        $reviewer = User::factory()->create();

        $id = $this->makeAssignment(null, $product->id, $reviewer->id);

        $this->deleteJson("/api/admin/user-article-reviewers/{$id}")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseMissing('user_article_reviewer_assignments', ['id' => $id]);
    }

    public function test_destroy_returns_404_for_missing_assignment(): void
    {
        $this->actingAsRole('superadmin');

        $this->deleteJson('/api/admin/user-article-reviewers/999999')
            ->assertStatus(404);
    }
}
