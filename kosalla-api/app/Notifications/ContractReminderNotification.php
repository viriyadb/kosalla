<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Ringkasan Senin pagi: kontrak yang perlu ditindaklanjuti (fitur 20 fase 2). */
class ContractReminderNotification extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param  array<int, array<string,mixed>>  $rows  dari ContractAttentionService::rows() */
    public function __construct(public array $rows, public array $counts) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $subject = "[Kosalla] {$this->counts['total']} kontrak perlu ditindaklanjuti";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.contract-reminder', [
                'subjectLine' => $subject,
                'rows'        => $this->rows,
                'counts'      => $this->counts,
                'preheader'   => "Sudah habis {$this->counts['expired']} · 30 hari lagi atau kurang {$this->counts['soon']} · masa pengingat {$this->counts['reminder']}.",
                'reason'      => 'Anda menerima email ini karena terdaftar sebagai Admin atau CEO Kosalla. Dikirim tiap Senin pagi, tidak dikirim kalau tidak ada kontrak yang perlu ditindaklanjuti.',
                // CEO tidak bisa membuka halaman Admin, jadi tanpa tautan.
                'url'         => (int) $notifiable->master_role_id === 1
                    ? rtrim(config('app.frontend_url', ''), '/') . '/admin/contracts'
                    : null,
            ]);
    }
}
