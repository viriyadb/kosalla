<?php

namespace Tests\Feature\Auth;

use App\Jobs\SendPasswordResetLink;
use App\Models\Organization;
use App\Models\User;
use App\Notifications\PasswordResetLinkNotification;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\Feature\ApiTestCase;

/** Huruf besar/kecil di email tidak membedakan akun (keputusan user 29 Des 2026). */
class EmailCaseTest extends ApiTestCase
{
    private function user(string $email, string $password = 'Kasir#2026'): User
    {
        return User::factory()->create(['email' => $email, 'password' => Hash::make($password)]);
    }

    private function login(string $email, string $password = 'Kasir#2026')
    {
        return $this->postJson('/api/auth/login', compact('email', 'password'));
    }

    public function test_login_ignores_case_both_ways(): void
    {
        $lower = $this->user('budi@uji.test');
        $upper = $this->user('Sari@Uji.test');

        $this->login('Budi@UJI.test')->assertOk()->assertJsonPath('user.id', $lower->id);
        $this->login('sari@uji.test')->assertOk()->assertJsonPath('user.id', $upper->id);
        $this->login('Budi@uji.test', 'Salah#2026')->assertStatus(422);
    }

    /** Dua akun lama yang hanya beda huruf: hanya ketikan persis yang masuk, tidak pernah ke akun orang lain. */
    public function test_existing_twins_only_match_exactly(): void
    {
        $a = $this->user('kembar@uji.test', 'Pertama#2026');
        $b = $this->user('Kembar@uji.test', 'Kedua#2026');

        $this->login('kembar@uji.test', 'Pertama#2026')->assertOk()->assertJsonPath('user.id', $a->id);
        $this->login('Kembar@uji.test', 'Kedua#2026')->assertOk()->assertJsonPath('user.id', $b->id);
        $this->login('KEMBAR@uji.test', 'Pertama#2026')->assertStatus(422);
    }

    /** Garis bawah di email tidak boleh berlaku sebagai "huruf apa saja". */
    public function test_underscore_is_literal(): void
    {
        $this->user('andixs@uji.test');
        $this->login('andi_s@uji.test')->assertStatus(422);
    }

    public function test_forgot_and_reset_password_ignore_case(): void
    {
        Notification::fake();
        $user = $this->user('Sari@Uji.test');

        SendPasswordResetLink::dispatchSync('sari@uji.test');
        Notification::assertSentTo($user, PasswordResetLinkNotification::class);

        $this->travel(2)->minutes();
        $token = Password::broker()->createToken($user);
        $this->postJson('/api/auth/reset-password', ['email' => 'SARI@uji.test', 'token' => $token,
            'password' => 'Baru#20261', 'password_confirmation' => 'Baru#20261'])->assertOk();
        $this->assertTrue(Hash::check('Baru#20261', $user->fresh()->password));
    }

    public function test_admin_cannot_create_or_rename_into_a_twin(): void
    {
        $this->actingAsRole('superadmin');
        $this->user('budi@uji.test');
        $other = $this->user('lain@uji.test');
        $body = ['name' => 'Budi', 'email' => 'BUDI@uji.test', 'password' => 'Kasir#2026',
            'organization_id' => Organization::factory()->create()->id, 'master_role_id' => $other->master_role_id
                ?? \Illuminate\Support\Facades\DB::table('master_roles')->value('id')];

        $this->postJson('/api/admin/users', $body)->assertStatus(422)->assertJsonValidationErrors('email');
        $this->putJson("/api/admin/users/{$other->id}", ['email' => 'Budi@uji.test'])
            ->assertStatus(422)->assertJsonValidationErrors('email');
        // Mengubah huruf besar/kecil email sendiri tetap boleh.
        $this->putJson("/api/admin/users/{$other->id}", ['email' => 'Lain@uji.test'])->assertOk();
    }

    public function test_existing_twin_can_still_be_edited_without_changing_email(): void
    {
        $this->actingAsRole('superadmin');
        $this->user('kembar@uji.test');
        $b = $this->user('Kembar@uji.test');

        $this->putJson("/api/admin/users/{$b->id}", ['name' => 'Nama Baru', 'email' => 'Kembar@uji.test'])->assertOk();
    }
}
