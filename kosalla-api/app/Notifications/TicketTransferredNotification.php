<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Support\EmailFormat;
use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class TicketTransferredNotification extends Notification implements ShouldQueue
{
    use Queueable;

    // Nullable + default: job antrean lama (dibuat sebelum properti ini ada)
    // tetap bisa diproses setelah deploy.
    public ?CarbonInterface $transferredAt = null;

    /**
     * $transferredAt opsional (default: saat notifikasi dibuat, yaitu saat
     * transfer) supaya waktu di email tidak bergeser oleh antrean.
     */
    public function __construct(
        public Ticket $ticket,
        public string $fromTeamName,
        public string $toTeamName,
        public string $byUserName,
        public string $note,
        ?CarbonInterface $transferredAt = null
    ) {
        $this->transferredAt = $transferredAt ?? now();
    }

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

        $subject = "[{$t->ticket_number}] Dipindah ke {$this->toTeamName}: {$t->subject}";

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-transferred', [
                'ticket'        => $t,
                'subjectLine'   => $subject,
                'frontendUrl'   => EmailFormat::ticketUrl($t),
                'fromTeamName'  => $this->fromTeamName,
                'toTeamName'    => $this->toTeamName,
                'byUserName'    => $this->byUserName,
                'note'          => $this->note,
                'transferredAt' => EmailFormat::dateTime($this->transferredAt ?? now()),
                'preheader'     => "{$this->byUserName} memindahkan tiket dari {$this->fromTeamName} ke {$this->toTeamName}.",
                'reason'        => "Anda menerima email ini karena Anda anggota {$this->toTeamName}.",
            ]);
    }
}
