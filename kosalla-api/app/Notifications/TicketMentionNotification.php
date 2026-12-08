<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Models\TicketComment;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Str;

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
        $t = $this->ticket->loadMissing(['organization:id,name']);
        $subject = "[Kosalla] {$t->ticket_number} | {$this->byUserName} menyebut Anda di catatan internal";
        $excerpt = Str::limit(trim(preg_replace('/\s+/', ' ', html_entity_decode(strip_tags((string) $this->comment->body)))), 300);

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-mention', [
                'ticket'      => $t,
                'subjectLine' => $subject,
                'byUserName'  => $this->byUserName,
                'excerpt'     => $excerpt,
                'frontendUrl' => rtrim(config('app.frontend_url', ''), '/') . "/portal/tickets/{$t->id}",
            ]);
    }
}
