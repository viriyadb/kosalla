<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Support\EmailFormat;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class TicketClosedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Ticket $ticket,
        public ?string $closerName = null
    ) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $t = $this->ticket->loadMissing([
            'creator:id,name,email',
            'organization:id,name',
            'location:id,name',
            'inventoryItem:id,name',
        ]);

        $subject = "[{$t->ticket_number}] Tiket ditutup: {$t->subject}";

        $closedAt = $t->closed_at ?? now();
        $createdAt = $t->created_at ?? $closedAt;
        $duration = EmailFormat::duration($createdAt, $closedAt);
        $closer = trim((string) $this->closerName);

        // Email ini juga ke customer: pesan terakhir HANYA dari pesan non-internal.
        $lastMessage = TicketComment::query()
            ->where('ticket_id', $t->id)
            ->where('is_internal', false)
            ->with(['user:id,name,master_role_id,organization_id', 'user.organization:id,name'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->first();

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-closed', [
                'ticket' => $t,
                'subjectLine' => $subject,
                'frontendUrl' => EmailFormat::ticketUrl($t),
                'closerName' => $closer !== '' ? $closer : null,
                'closedAt' => EmailFormat::dateTime($closedAt),
                'createdAt' => EmailFormat::dateTime($createdAt),
                'duration' => $duration,
                'lastMessage' => $lastMessage,
                'lastOrigin' => $lastMessage ? EmailFormat::senderOrigin($lastMessage->user, $t->organization?->name) : null,
                'preheader' => ($closer !== '' ? "Tiket ditutup oleh {$closer}." : 'Tiket ditutup.') . " Lama penanganan {$duration}.",
                'reason' => EmailFormat::ticketReason($notifiable, $t),
            ]);
    }
}
