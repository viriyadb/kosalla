<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Tests\Feature\ApiTestCase;

class AuthTest extends ApiTestCase
{
    public function test_login_success_returns_token_and_user(): void
    {
        User::factory()->create([
            'email' => 'agent@example.test',
            'password' => Hash::make('secret123'),
        ]);

        $res = $this->postJson('/api/auth/login', [
            'email' => 'agent@example.test',
            'password' => 'secret123',
        ]);

        $res->assertOk()
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email']])
            ->assertJsonPath('user.email', 'agent@example.test');
    }

    public function test_login_with_wrong_password_is_rejected(): void
    {
        User::factory()->create([
            'email' => 'agent@example.test',
            'password' => Hash::make('secret123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'agent@example.test',
            'password' => 'salah-password',
        ])->assertStatus(422);
    }

    public function test_me_requires_authentication(): void
    {
        $this->getJson('/api/auth/me')->assertStatus(401);
    }

    public function test_me_returns_current_user(): void
    {
        $user = $this->actingAsRole('superadmin');

        $this->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.master_role', 'superadmin');
    }
}
