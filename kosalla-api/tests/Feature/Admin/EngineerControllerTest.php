<?php

namespace Tests\Feature\Admin;

use App\Models\Engineer;
use App\Models\User;
use Tests\Feature\ApiTestCase;

class EngineerControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_engineers(): void
    {
        $this->getJson('/api/admin/engineers')->assertStatus(401);
    }

    public function test_index_lists_engineers(): void
    {
        $this->actingAsRole('superadmin');
        Engineer::factory()->create();

        $this->getJson('/api/admin/engineers')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'user_id', 'level']], 'current_page']);
    }

    public function test_store_creates_engineer(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create();

        $this->postJson('/api/admin/engineers', [
            'user_id' => $user->id,
            'level' => 'L2',
        ])->assertStatus(201);

        $this->assertDatabaseHas('engineers', ['user_id' => $user->id, 'level' => 'L2']);
    }

    public function test_store_requires_user_id_and_level(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/engineers', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id', 'level']);
    }

    public function test_store_rejects_duplicate_user(): void
    {
        $this->actingAsRole('superadmin');
        $engineer = Engineer::factory()->create();

        $this->postJson('/api/admin/engineers', [
            'user_id' => $engineer->user_id,
            'level' => 'L1',
        ])->assertStatus(422)->assertJsonValidationErrors(['user_id']);
    }

    public function test_show_returns_engineer(): void
    {
        $this->actingAsRole('superadmin');
        $engineer = Engineer::factory()->create(['level' => 'Senior']);

        $this->getJson("/api/admin/engineers/{$engineer->id}")
            ->assertOk()
            ->assertJsonPath('level', 'Senior');
    }

    public function test_update_changes_level(): void
    {
        $this->actingAsRole('superadmin');
        $engineer = Engineer::factory()->create(['level' => 'L1']);

        $this->putJson("/api/admin/engineers/{$engineer->id}", ['level' => 'L3'])
            ->assertOk()
            ->assertJsonPath('level', 'L3');
    }

    public function test_destroy_deletes_engineer(): void
    {
        $this->actingAsRole('superadmin');
        $engineer = Engineer::factory()->create();

        $this->deleteJson("/api/admin/engineers/{$engineer->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Engineer deleted');

        $this->assertDatabaseMissing('engineers', ['id' => $engineer->id]);
    }

    public function test_candidates_lists_users_without_engineer_profile(): void
    {
        $this->actingAsRole('superadmin');
        $candidate = User::factory()->create(['name' => 'Kandidat Bebas']);

        $this->getJson('/api/admin/engineers/candidates')
            ->assertOk()
            ->assertJsonFragment(['id' => $candidate->id]);
    }
}
