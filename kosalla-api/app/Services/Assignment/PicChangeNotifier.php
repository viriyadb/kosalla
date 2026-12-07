<?php

namespace App\Services\Assignment;

use App\Models\Ticket;
use App\Models\User;
use App\Notifications\TicketAssignedNotification;
use App\Services\NotificationRecipientService;
use Illuminate\Support\Facades\Notification;

/**
 * Email ganti PIC (fitur 9/10): ke PIC baru, dan ke PIC lama kalau berbeda.
 * Dipakai ganti PIC manual dan "Alihkan tiket aktif".
 */
class PicChangeNotifier
{
    public function __construct(private NotificationRecipientService $recipients) {}

    public function notify(Ticket $ticket, User $actor, ?User $old, string $reason, ?string $note): void
    {
        $new = User::find($ticket->assigned_to);
        $label = implode(' · ', array_filter([$reason, $note !== null ? trim($note) : null]));

        if ($new && !empty($new->email)) {
            $this->recipients->logDispatch(TicketAssignedNotification::class, $ticket, collect([$new]), 'ticket.pic.change.new');
            Notification::send($new, new TicketAssignedNotification($ticket, 'new', $actor->name, $label));
        }

        if ($old && !empty($old->email) && $old->id !== $new?->id) {
            $this->recipients->logDispatch(TicketAssignedNotification::class, $ticket, collect([$old]), 'ticket.pic.change.old');
            Notification::send($old, new TicketAssignedNotification($ticket, 'old', $actor->name, $label, $new?->name));
        }
    }
}
