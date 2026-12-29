<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Support\EmailFormat;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Pemberitahuan penugasan PIC (paket penugasan):
 * - audience 'new': tiket kini ditugaskan ke penerima (ganti PIC / sweep);
 * - audience 'old': tiket dialihkan dari penerima ke PIC lain (ganti PIC).
 */
class TicketAssignedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Ticket $ticket,
        public string $audience,
        public ?string $byUserName = null,
        public ?string $reason = null,
        public ?string $newPicName = null,
    ) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $t = $this->ticket->loadMissing(['creator:id,name,email', 'organization:id,name', 'teamGroup:id,name']);

        $isOld = $this->audience === 'old';
        $label = $isOld ? 'PIC DIALIHKAN' : 'DITUGASKAN KE ANDA';
        $subject = "[Kosalla] {$t->ticket_number} | {$label} | subject : {$t->subject}";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-assigned', [
                'ticket'      => $t,
                'subjectLine' => $subject,
                'frontendUrl' => EmailFormat::ticketUrl($t),
                'audience'    => $this->audience,
                'byUserName'  => $this->byUserName,
                'reason'      => $this->reason,
                'newPicName'  => $this->newPicName,
                'preheader'   => $isOld
                    ? "Tiket {$t->ticket_number} dialihkan ke " . ($this->newPicName ?: 'PIC lain') . '.'
                    : "Tiket {$t->ticket_number} sekarang Anda pegang.",
                // `reason` sudah dipakai untuk alasan ganti PIC.
                'reasonLine'  => $isOld
                    ? 'Anda menerima email ini karena sebelumnya Anda PIC tiket ini.'
                    : 'Anda menerima email ini karena ditugaskan sebagai PIC tiket ini.',
            ]);
    }
}
