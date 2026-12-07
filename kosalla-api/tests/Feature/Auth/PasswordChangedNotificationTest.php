<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\PasswordChangedNotification;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

class PasswordChangedNotificationTest extends ApiTestCase
{
    public function test_mail_uses_design_b_account_layout(): void
    {
        config(['app.frontend_url' => 'https://kosalla.test/']);
        $user = User::factory()->make(['name' => 'Hendra Gunawan', 'email' => 'hendra@mitraagro.co.id']);

        $mail = (new PasswordChangedNotification(Carbon::parse('2026-12-02 04:40:00', 'UTC')))->toMail($user);
        $html = (string) $mail->render();

        $this->assertSame('Password akun Kosalla Anda baru saja diganti', $mail->subject);
        $this->assertStringContainsString('KOSALLA', $html);
        $this->assertStringContainsString('#99f6e4;">Ticketing &amp; KMS</td>', $html);
        $this->assertStringContainsString('Akun Kosalla', $html);
        $this->assertStringContainsString('Password Anda baru saja diganti', $html);
        $this->assertStringContainsString('Halo Hendra, password akun Kosalla <b>hendra@mitraagro.co.id</b> diganti pada <b>2 Des 2026, 11.40 WIB</b>. Semua perangkat yang sedang masuk sudah dikeluarkan.', $html);
        $this->assertStringContainsString('Masuk ke Kosalla', $html);
        $this->assertStringContainsString('href="https://kosalla.test/login"', $html);
        $this->assertStringContainsString('Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya.', $html);
        $this->assertStringContainsString('Email ini dikirim karena password akun Anda diganti lewat fitur lupa password.', $html);
        $this->assertStringContainsString('Password akun Anda diganti pada 2 Des 2026, 11.40 WIB.</span>', $html);

        // Email akun tanpa tiket: kaki tidak menyebut tiket.
        $this->assertStringContainsString('Email otomatis dari Kosalla, jangan dibalas.', $html);
        $this->assertStringNotContainsString('tidak masuk ke tiket', $html);

        foreach (['reset-password', 'TCK-', 'portal/tickets', '<style', '<img'] as $bad) {
            $this->assertStringNotContainsString($bad, $html, $bad);
        }
    }
}
