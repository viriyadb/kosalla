<?php

namespace Tests\Feature\Auth;

use App\Jobs\SendPasswordResetLink;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\ApiTestCase;

class CaptchaTest extends ApiTestCase
{
    private const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
    private const FAILED = 'Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.captcha.secret' => 'secret-uji']);
        User::factory()->create([
            'email' => 'hendra@mitraagro.co.id',
            'password' => Hash::make('Kasir#2026'),
        ]);
    }

    private function fakeGoogle(bool $success): void
    {
        Http::fake([self::VERIFY_URL => Http::response(['success' => $success, 'error-codes' => $success ? [] : ['invalid-input-response']])]);
    }

    private function login(array $extra = [])
    {
        return $this->postJson('/api/auth/login', ['email' => 'hendra@mitraagro.co.id', 'password' => 'Kasir#2026'] + $extra);
    }

    public function test_login_with_valid_token_succeeds_and_sends_secret_token_and_ip(): void
    {
        $this->fakeGoogle(true);

        $this->login(['captcha_token' => 'tok-1'])->assertOk()->assertJsonStructure(['token', 'user']);

        Http::assertSent(fn (Request $r) => $r->url() === self::VERIFY_URL
            && $r['secret'] === 'secret-uji'
            && $r['response'] === 'tok-1'
            && $r['remoteip'] === '127.0.0.1');
    }

    public function test_login_without_token_is_rejected_without_calling_google(): void
    {
        Http::fake();

        $this->login()->assertStatus(422)->assertExactJson(['message' => self::FAILED]);

        Http::assertNothingSent();
    }

    public function test_login_rejected_by_google_even_with_correct_password(): void
    {
        $this->fakeGoogle(false);

        $this->login(['captcha_token' => 'tok-palsu'])->assertStatus(422)->assertExactJson(['message' => self::FAILED]);
    }

    public function test_login_rejected_when_google_is_unreachable(): void
    {
        $calls = 0;
        Http::fake(function () use (&$calls) {
            $calls++;
            throw new ConnectionException('timeout');
        });

        $this->login(['captcha_token' => 'tok-1'])->assertStatus(422)->assertExactJson(['message' => self::FAILED]);

        // Dicoba dua kali, lalu tetap ditolak: login tidak pernah lolos tanpa jawaban Google.
        $this->assertSame(2, $calls);
    }

    public function test_login_succeeds_when_google_answers_on_the_second_try(): void
    {
        $calls = 0;
        Http::fake(function () use (&$calls) {
            if (++$calls === 1) {
                throw new ConnectionException('timeout');
            }

            return Http::response(['success' => true]);
        });

        $this->login(['captcha_token' => 'tok-1'])->assertOk()->assertJsonStructure(['token', 'user']);

        $this->assertSame(2, $calls);
    }

    public function test_rejection_from_google_is_not_retried(): void
    {
        $this->fakeGoogle(false);

        $this->login(['captcha_token' => 'tok-palsu'])->assertStatus(422);

        Http::assertSentCount(1);
    }

    public function test_login_rejected_when_google_answers_with_non_json(): void
    {
        Http::fake([self::VERIFY_URL => Http::response('bad gateway', 502)]);

        $this->login(['captcha_token' => 'tok-1'])->assertStatus(422)->assertExactJson(['message' => self::FAILED]);
    }

    public function test_forgot_password_requires_valid_token_before_dispatching(): void
    {
        Queue::fake();
        Http::fake([self::VERIFY_URL => Http::sequence()->push(['success' => false])->push(['success' => true])]);

        $this->postJson('/api/auth/forgot-password', ['email' => 'hendra@mitraagro.co.id', 'captcha_token' => 'tok-palsu'])
            ->assertStatus(422)->assertExactJson(['message' => self::FAILED]);
        Queue::assertNothingPushed();

        $this->postJson('/api/auth/forgot-password', ['email' => 'hendra@mitraagro.co.id', 'captcha_token' => 'tok-2'])->assertOk();
        Queue::assertPushed(SendPasswordResetLink::class, 1);
    }

    public function test_check_is_skipped_when_secret_is_not_configured(): void
    {
        config(['services.captcha.secret' => '']);
        Http::fake();

        $this->login()->assertOk();

        Http::assertNothingSent();
    }
}
