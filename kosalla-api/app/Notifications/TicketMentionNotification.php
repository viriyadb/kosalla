<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Models\TicketComment;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use App\Support\EmailFormat;
use App\Support\HtmlSanitizer;

/** Email untuk rekan yang disebut di catatan internal (fitur 14 fase 2). */
class TicketMentionNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Ticket $ticket,
        public TicketComment $comment,
        public string $byUserName,
    ) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $t = $this->ticket->loadMissing(['organization:id,name', 'assignee:id,name']);
        $subject = "[Kosalla] {$t->ticket_number} | {$this->byUserName} menyebut Anda di catatan internal";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-mention', [
                'ticket'      => $t,
                'comment'     => $this->comment,
                'subjectLine' => $subject,
                'byUserName'  => $this->byUserName,
                'frontendUrl' => EmailFormat::ticketUrl($t),
                'preheader'   => "{$this->byUserName}: " . EmailFormat::snippet(HtmlSanitizer::cleanForEmail($this->comment->body)),
                'reason'      => 'Anda menerima email ini karena disebut (@) di tiket ini.',
            ]);
    }
}
