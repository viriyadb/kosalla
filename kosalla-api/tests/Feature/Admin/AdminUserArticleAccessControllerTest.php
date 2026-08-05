<?php

namespace Tests\Feature\Admin;

use App\Models\User;
use Tests\Feature\ApiTestCase;

class AdminUserArticleAccessControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_access(): void
    {
        $this->getJson('/api/admin/user-article-access')->assertStatus(401);
    }

    public function test_guest_cannot_upsert_access(): void
    {
        $this->postJson('/api/admin/user-article-access', [])->assertStatus(401);
    }

    public function test_index_returns_only_internal_users(): void
    {
        $this->actingAsRole('superadmin');

        $internal = User::factory()->create([
            'master_role_id' => 2,
            'email' => 'internal@example.test',
        ]);
        $external = User::factory()->create([
            'master_role_id' => 3,
            'email' => 'external@example.test',
        ]);

        $this->getJson('/api/admin/user-article-access')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [[
                    'id', 'name', 'email', 'master_role_id',
                    'can_create', 'can_review', 'can_publish',
                ]],
            ])
            ->assertJsonFragment(['email' => 'internal@example.test'])
            ->assertJsonMissing(['email' => 'external@example.test']);
    }

    public function test_upsert_grants_full_access(): void
    {
        $this->actingAsRole('superadmin');

        $user = User::factory()->create(['master_role_id' => 2]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $user->id,
            'mode' => 'create_review_publish',
        ])->assertOk()
            ->assertJsonPath('ok', true);

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'can_create' => true,
            'can_review' => true,
            'can_publish' => true,
        ]);
    }

    public function test_upsert_create_only_sets_single_flag(): void
    {
        $this->actingAsRole('superadmin');

        $user = User::factory()->create([
            'master_role_id' => 1,
            'can_create' => true,
            'can_review' => true,
            'can_publish' => true,
        ]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $user->id,
            'mode' => 'create_only',
        ])->assertOk();

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'can_create' => true,
            'can_review' => false,
            'can_publish' => false,
        ]);
    }

    public function test_upsert_none_clears_all_flags(): void
    {
        $this->actingAsRole('superadmin');

        $user = User::factory()->create([
            'master_role_id' => 2,
            'can_create' => true,
            'can_review' => true,
            'can_publish' => true,
        ]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $user->id,
            'mode' => 'none',
        ])->assertOk();

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'can_create' => false,
            'can_review' => false,
            'can_publish' => false,
        ]);
    }

    public function test_upsert_rejects_non_internal_user(): void
    {
        $this->actingAsRole('superadmin');

        $external = User::factory()->create(['master_role_id' => 3]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $external->id,
            'mode' => 'create_only',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Target user harus role internal (1/2)');
    }

    public function test_upsert_validation_error_when_mode_missing(): void
    {
        $this->actingAsRole('superadmin');

        $user = User::factory()->create(['master_role_id' => 2]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $user->id,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['mode']);
    }

    public function test_upsert_validation_error_when_mode_invalid(): void
    {
        $this->actingAsRole('superadmin');

        $user = User::factory()->create(['master_role_id' => 2]);

        $this->postJson('/api/admin/user-article-access', [
            'user_id' => $user->id,
            'mode' => 'bogus_mode',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['mode']);
    }

    public function test_upsert_validation_error_when_user_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/user-article-access', [
            'mode' => 'create_only',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }
}
