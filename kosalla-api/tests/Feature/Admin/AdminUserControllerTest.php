<?php

namespace Tests\Feature\Admin;

use App\Models\Location;
use App\Models\MasterRole;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Tests\Feature\ApiTestCase;

class AdminUserControllerTest extends ApiTestCase
{
    /** Valid password memenuhi policy: min 8, upper+lower, angka, simbol. */
    private const VALID_PASSWORD = 'Aa1!aa22';

    public function test_guest_cannot_list_users(): void
    {
        $this->getJson('/api/admin/users')->assertStatus(401);
    }

    public function test_guest_cannot_store_user(): void
    {
        $this->postJson('/api/admin/users', [])->assertStatus(401);
    }

    public function test_index_lists_users_paginated(): void
    {
        $admin = $this->actingAsRole('superadmin');

        $this->getJson('/api/admin/users')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'email']], 'current_page', 'total'])
            ->assertJsonFragment(['id' => $admin->id]);
    }

    public function test_index_can_filter_by_search(): void
    {
        $this->actingAsRole('superadmin');
        $target = User::factory()->create(['name' => 'Zulkarnaen Unik']);
        User::factory()->create(['name' => 'Someone Else']);

        $this->getJson('/api/admin/users?search=Zulkarnaen')
            ->assertOk()
            ->assertJsonFragment(['id' => $target->id])
            ->assertJsonMissing(['name' => 'Someone Else']);
    }

    public function test_store_creates_user_when_valid(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);
        $role = MasterRole::factory()->create();

        $this->postJson('/api/admin/users', [
            'name' => 'New Staff',
            'email' => 'new.staff@example.com',
            'password' => self::VALID_PASSWORD,
            'organization_id' => $org->id,
            'location_id' => $location->id,
            'master_role_id' => $role->id,
        ])
            ->assertStatus(201)
            ->assertJsonPath('name', 'New Staff')
            ->assertJsonPath('email', 'new.staff@example.com');

        $this->assertDatabaseHas('users', [
            'email' => 'new.staff@example.com',
            'organization_id' => $org->id,
            'location_id' => $location->id,
            'master_role_id' => $role->id,
        ]);

        // Password harus di-hash, bukan plaintext.
        $created = User::where('email', 'new.staff@example.com')->first();
        $this->assertNotSame(self::VALID_PASSWORD, $created->password);
        $this->assertTrue(Hash::check(self::VALID_PASSWORD, $created->password));
    }

    public function test_store_validates_required_fields(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/users', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'password', 'organization_id', 'master_role_id']);
    }

    public function test_store_rejects_weak_password_and_duplicate_email(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $role = MasterRole::factory()->create();
        $existing = User::factory()->create(['email' => 'dupe@example.com']);

        $this->postJson('/api/admin/users', [
            'name' => 'Weak Pwd',
            'email' => 'dupe@example.com',
            'password' => 'password', // tak ada upper/angka/simbol
            'organization_id' => $org->id,
            'master_role_id' => $role->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_show_returns_user(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create(['name' => 'Detail Guy']);

        $this->getJson("/api/admin/users/{$user->id}")
            ->assertOk()
            ->assertJsonPath('id', $user->id)
            ->assertJsonPath('name', 'Detail Guy');
    }

    public function test_update_changes_user_fields(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create(['name' => 'Old Name']);

        $this->putJson("/api/admin/users/{$user->id}", ['name' => 'New Name'])
            ->assertOk()
            ->assertJsonPath('name', 'New Name');

        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'New Name']);
    }

    public function test_update_rehashes_password_when_provided(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create();

        $this->putJson("/api/admin/users/{$user->id}", ['password' => self::VALID_PASSWORD])
            ->assertOk();

        $this->assertTrue(Hash::check(self::VALID_PASSWORD, $user->fresh()->password));
    }

    public function test_update_validates_weak_password(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create();

        $this->putJson("/api/admin/users/{$user->id}", ['password' => 'weak'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);
    }

    public function test_destroy_deletes_user(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create();

        $this->deleteJson("/api/admin/users/{$user->id}")
            ->assertOk()
            ->assertJsonPath('message', 'User deleted');

        $this->assertDatabaseMissing('users', ['id' => $user->id]);
    }
}
