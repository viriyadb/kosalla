<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\PasswordResetLinkNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

class PasswordResetLinkNotificationTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-02 03:40:00');
        config(['app.frontend_url' => 'https://kosalla.test/']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_reset_url_points_to_frontend_with_encoded_token_and_email(): void
    {
        $user = User::factory()->make(['email' => 'andi+test@viriya.co.id']);

        $url = (new PasswordResetLinkNotification('tok/123'))->resetUrl($user);

        $this->assertSame(
            'https://kosalla.test/reset-password?token=tok%2F123&email=andi%2Btest%40viriya.co.id',
            $url
        );
    }

    public function test_mail_subject_and_body_are_indonesian_with_wib_expiry(): void
    {
        $user = User::factory()->make(['name' => 'Hendra Gunawan', 'email' => 'hendra@mitraagro.co.id']);

        $mail = (new PasswordResetLinkNotification('tok123'))->toMail($user);
        $html = (string) $mail->render();

        $this->assertSame('Buat password baru akun Kosalla', $mail->subject);
        $this->assertStringContainsString('Hendra', $html);
        $this->assertStringContainsString('hendra@mitraagro.co.id', $html);
        $this->assertStringContainsString('Buat password baru', $html);
        $this->assertStringContainsString('2 Des 2026, 11.40 WIB', $html);
        $this->assertStringContainsString('hanya bisa dipakai sekali', $html);
        $this->assertStringContainsString('Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah.', $html);
    }

    public function test_notification_is_not_queued_itself(): void
    {
        $this->assertNotInstanceOf(ShouldQueue::class, new PasswordResetLinkNotification('tok123'));
    }
}
