<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\PasswordChangedNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\Feature\ApiTestCase;

class ResetPasswordTest extends ApiTestCase
{
    private const INVALID = 'Tautan ini sudah tidak berlaku. Minta tautan baru.';
    private const SUCCESS = 'Password sudah diganti. Silakan masuk dengan password baru.';

    private function makeUser(): User
    {
        return User::factory()->create([
            'email' => 'hendra@mitraagro.co.id',
            'password' => Hash::make('Lama#2025'),
        ]);
    }

    private function reset(string $email, string $token, string $password = 'Kasir#2026', ?string $confirmation = null)
    {
        return $this->postJson('/api/auth/reset-password', [
            'email' => $email,
            'token' => $token,
            'password' => $password,
            'password_confirmation' => $confirmation ?? $password,
        ]);
    }

    public function test_valid_token_changes_password_revokes_all_tokens_and_notifies(): void
    {
        Notification::fake();
        $user = $this->makeUser();
        $user->createToken('web');
        $user->createToken('hp');
        $token = Password::broker()->createToken($user);

        $this->reset($user->email, $token)->assertOk()->assertExactJson(['message' => self::SUCCESS]);

        $this->assertTrue(Hash::check('Kasir#2026', $user->fresh()->password));
        $this->assertSame(0, $user->tokens()->count());
        $this->assertFalse(DB::table('password_reset_tokens')->where('email', $user->email)->exists());
        Notification::assertSentTo($user, PasswordChangedNotification::class);
    }

    public function test_token_cannot_be_used_twice(): void
    {
        Notification::fake();
        $user = $this->makeUser();
        $token = Password::broker()->createToken($user);

        $this->reset($user->email, $token)->assertOk();

        $this->reset($user->email, $token, 'Kasir#2027')
            ->assertStatus(422)
            ->assertJsonPath('errors.token.0', self::INVALID);
    }

    public function test_expired_token_is_rejected(): void
    {
        $user = $this->makeUser();
        $token = Password::broker()->createToken($user);

        $this->travel(61)->minutes();

        $this->reset($user->email, $token)->assertStatus(422)->assertJsonPath('message', self::INVALID);
    }

    public function test_older_token_dies_when_a_newer_link_is_requested(): void
    {
        $user = $this->makeUser();
        $old = Password::broker()->createToken($user);
        $this->travel(2)->minutes();
        Password::broker()->createToken($user);

        $this->reset($user->email, $old)->assertStatus(422)->assertJsonPath('message', self::INVALID);
    }

    public function test_wrong_token_and_unknown_email_get_the_same_422(): void
    {
        $user = $this->makeUser();
        Password::broker()->createToken($user);

        $wrongToken = $this->reset($user->email, 'token-salah')->assertStatus(422);
        $unknown = $this->reset('tidakada@mitraagro.co.id', 'token-salah')->assertStatus(422);

        $this->assertSame(self::INVALID, $wrongToken->json('message'));
        $this->assertSame($wrongToken->json(), $unknown->json());
    }

    public function test_weak_password_is_rejected_and_token_stays_valid(): void
    {
        Notification::fake();
        $user = $this->makeUser();
        $token = Password::broker()->createToken($user);

        $this->reset($user->email, $token, 'kasir2026')->assertStatus(422)->assertJsonValidationErrors('password');

        $this->reset($user->email, $token)->assertOk();
    }

    public function test_space_counts_as_symbol(): void
    {
        Notification::fake();
        $user = $this->makeUser();
        $token = Password::broker()->createToken($user);

        $this->reset($user->email, $token, 'Kasir 2026')->assertOk();
    }

    public function test_confirmation_must_match(): void
    {
        $user = $this->makeUser();
        $token = Password::broker()->createToken($user);

        $this->reset($user->email, $token, 'Kasir#2026', 'Kasir#2025')
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');
    }

    public function test_reset_shares_the_ip_limit(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->reset('hendra@mitraagro.co.id', "salah-{$i}")->assertStatus(422);
        }

        $this->reset('hendra@mitraagro.co.id', 'salah-10')->assertStatus(429);
    }

    public function test_password_changed_mail_shows_wib_time_and_admin_hint(): void
    {
        Carbon::setTestNow('2026-12-02 04:40:00');
        $user = User::factory()->make(['name' => 'Hendra Gunawan', 'email' => 'hendra@mitraagro.co.id']);

        $mail = (new PasswordChangedNotification(now()))->toMail($user);
        $html = (string) $mail->render();
        Carbon::setTestNow();

        $this->assertSame('Password akun Kosalla Anda baru saja diganti', $mail->subject);
        $this->assertStringContainsString('2 Des 2026, 11.40 WIB', $html);
        $this->assertStringContainsString('Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya.', $html);
        $this->assertStringNotContainsString('reset-password', $html);
    }
}
