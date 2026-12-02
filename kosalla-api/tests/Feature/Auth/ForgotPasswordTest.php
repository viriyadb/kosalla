<?php

namespace Tests\Feature\Auth;

use App\Jobs\SendPasswordResetLink;
use App\Models\User;
use App\Notifications\PasswordResetLinkNotification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\ApiTestCase;

class ForgotPasswordTest extends ApiTestCase
{
    private const MESSAGE = 'Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim. Tautan berlaku 60 menit dan hanya bisa dipakai sekali.';

    public function test_registered_and_unregistered_emails_get_identical_response_and_both_dispatch_job(): void
    {
        Queue::fake();
        User::factory()->create(['email' => 'hendra@mitraagro.co.id']);

        $a = $this->postJson('/api/auth/forgot-password', ['email' => 'hendra@mitraagro.co.id']);
        $b = $this->postJson('/api/auth/forgot-password', ['email' => 'tidakada@mitraagro.co.id']);

        $a->assertOk()->assertExactJson(['message' => self::MESSAGE]);
        $b->assertOk()->assertExactJson(['message' => self::MESSAGE]);
        Queue::assertPushed(SendPasswordResetLink::class, 2);
    }

    public function test_email_is_trimmed_before_dispatch(): void
    {
        Queue::fake();

        $this->postJson('/api/auth/forgot-password', ['email' => '  hendra@mitraagro.co.id  '])->assertOk();

        Queue::assertPushed(SendPasswordResetLink::class, fn ($job) => $job->email === 'hendra@mitraagro.co.id');
    }

    public function test_invalid_email_format_returns_422(): void
    {
        Queue::fake();

        $this->postJson('/api/auth/forgot-password', ['email' => 'bukan-email'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('email');

        Queue::assertNothingPushed();
    }

    public function test_eleventh_request_from_same_ip_within_15_minutes_is_429(): void
    {
        Queue::fake();

        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/auth/forgot-password', ['email' => "u{$i}@mitraagro.co.id"])->assertOk();
        }

        $res = $this->postJson('/api/auth/forgot-password', ['email' => 'u10@mitraagro.co.id'])->assertStatus(429);
        $this->assertMatchesRegularExpression(
            '/^Terlalu banyak permintaan dari jaringan ini\. Coba lagi dalam \d+ menit\.$/',
            $res->json('message')
        );

        $this->travel(15)->minutes();
        $this->travel(1)->seconds();

        $this->postJson('/api/auth/forgot-password', ['email' => 'u11@mitraagro.co.id'])->assertOk();
    }

    public function test_request_is_logged_with_ip_and_masked_email(): void
    {
        Queue::fake();
        Log::spy();

        $this->postJson('/api/auth/forgot-password', ['email' => 'hendra@mitraagro.co.id'])->assertOk();

        Log::shouldHaveReceived('info')->with('password.forgot.requested', [
            'ip' => '127.0.0.1',
            'email' => 'he***@mitraagro.co.id',
        ]);
    }

    public function test_short_local_part_is_masked_to_one_letter(): void
    {
        Queue::fake();
        Log::spy();

        $this->postJson('/api/auth/forgot-password', ['email' => 'ab@x.id'])->assertOk();

        Log::shouldHaveReceived('info')->with('password.forgot.requested', [
            'ip' => '127.0.0.1',
            'email' => 'a***@x.id',
        ]);
    }

    public function test_job_sends_reset_link_to_registered_user(): void
    {
        Notification::fake();
        $user = User::factory()->create(['email' => 'hendra@mitraagro.co.id']);

        (new SendPasswordResetLink('hendra@mitraagro.co.id'))->handle();

        Notification::assertSentTo($user, PasswordResetLinkNotification::class);
        $this->assertTrue(DB::table('password_reset_tokens')->where('email', 'hendra@mitraagro.co.id')->exists());
    }

    public function test_job_does_nothing_for_unknown_email(): void
    {
        Notification::fake();

        (new SendPasswordResetLink('tidakada@mitraagro.co.id'))->handle();

        Notification::assertNothingSent();
        $this->assertFalse(DB::table('password_reset_tokens')->where('email', 'tidakada@mitraagro.co.id')->exists());
    }

    public function test_job_sends_at_most_one_link_per_email_per_minute(): void
    {
        Notification::fake();
        $user = User::factory()->create(['email' => 'hendra@mitraagro.co.id']);

        (new SendPasswordResetLink('hendra@mitraagro.co.id'))->handle();
        (new SendPasswordResetLink('hendra@mitraagro.co.id'))->handle();

        Notification::assertSentToTimes($user, PasswordResetLinkNotification::class, 1);
    }
}
