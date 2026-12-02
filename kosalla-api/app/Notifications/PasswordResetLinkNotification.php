<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Email tautan "Buat password baru". Sengaja TIDAK ShouldQueue: dikirim dari
 * job SendPasswordResetLink yang sudah berjalan di antrean.
 */
class PasswordResetLinkNotification extends Notification
{
    public function __construct(public string $token) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function resetUrl($notifiable): string
    {
        return rtrim((string) config('app.frontend_url'), '/')
            . '/reset-password?token=' . urlencode($this->token)
            . '&email=' . urlencode($notifiable->email);
    }

    public function toMail($notifiable): MailMessage
    {
        $expiresAt = now()
            ->addMinutes((int) config('auth.passwords.users.expire'))
            ->timezone('Asia/Jakarta')
            ->locale('id')
            ->translatedFormat('j M Y, H.i') . ' WIB';

        return (new MailMessage)
            ->subject('Buat password baru akun Kosalla')
            ->view('emails.password-reset-link', [
                'name' => $notifiable->name,
                'email' => $notifiable->email,
                'url' => $this->resetUrl($notifiable),
                'expiresAt' => $expiresAt,
            ]);
    }
}
