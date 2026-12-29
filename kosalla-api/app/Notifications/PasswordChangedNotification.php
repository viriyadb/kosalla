<?php

namespace App\Notifications;

use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Pemberitahuan setelah password diganti lewat lupa password, supaya pemilik
 * akun tahu kalau ternyata bukan dia yang mengganti.
 */
class PasswordChangedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public CarbonInterface $changedAt) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Password akun Kosalla Anda baru saja diganti')
            ->view('emails.password-changed', [
                'name' => $notifiable->name,
                'email' => $notifiable->email,
                'changedAt' => $this->changedAt->copy()
                    ->timezone('Asia/Jakarta')
                    ->locale('id')
                    ->translatedFormat('j M Y, H.i') . ' WIB',
                'loginUrl' => rtrim((string) config('app.frontend_url'), '/') . '/login',
            ]);
    }
}
