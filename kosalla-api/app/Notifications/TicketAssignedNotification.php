<?php

namespace App\Notifications;

use App\Models\Ticket;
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
        $t = $this->ticket->loadMissing(['creator:id,name,email', 'organization:id,name']);

        $label = $this->audience === 'old' ? 'PIC DIALIHKAN' : 'DITUGASKAN KE ANDA';
        $subject = "[Kosalla] {$t->ticket_number} | {$label} | subject : {$t->subject}";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-assigned', [
                'ticket'      => $t,
                'subjectLine' => $subject,
                'frontendUrl' => rtrim(config('app.frontend_url', ''), '/') . "/portal/tickets/{$t->id}",
                'audience'    => $this->audience,
                'byUserName'  => $this->byUserName,
                'reason'      => $this->reason,
                'newPicName'  => $this->newPicName,
            ]);
    }
}
