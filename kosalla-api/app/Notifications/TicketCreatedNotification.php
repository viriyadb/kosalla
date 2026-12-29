<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Support\EmailFormat;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class TicketCreatedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Ticket $ticket) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $t = $this->ticket->loadMissing(['creator:id,name,email', 'organization:id,name', 'location:id,name', 'inventoryItem:id,name']);

        $subject = "[{$t->ticket_number}] Tiket baru: {$t->subject}";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-created', [
                'ticket' => $t,
                'subjectLine' => $subject,
                'frontendUrl' => EmailFormat::ticketUrl($t),
                'reason' => EmailFormat::ticketReason($notifiable, $t),
            ]);
    }
}
