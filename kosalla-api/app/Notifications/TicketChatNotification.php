<?php

namespace App\Notifications;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Support\EmailFormat;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Email pesan di tiket. Satu notifikasi, empat tampilan (penerima TIDAK
 * ditentukan di sini — tetap oleh TicketCommentController):
 * - balasan biasa            → "Balasan dari X"
 * - catatan internal         → "Catatan internal dari X" (pita kuning)
 * - konfirmasi ke penulis    → "Balasan Anda terkirim" / "Catatan internal Anda tersimpan"
 */
class TicketChatNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Ticket $ticket,
        public TicketComment $comment,
        public string $senderName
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
            'assignee:id,name',
        ]);

        $c = $this->comment->loadMissing([
            'user:id,name,email,master_role_id,organization_id',
            'user.organization:id,name',
        ]);

        // Penerima adalah penulis pesan → email konfirmasi.
        $notifiableId = (int) ($notifiable?->id ?? 0);
        $commentUserId = (int) ($c?->user_id ?? 0);
        $isSelf = ($notifiableId > 0 && $commentUserId > 0 && $notifiableId === $commentUserId);
        $isInternal = (bool) $c->is_internal;

        $authorName = (string) ($c->user?->name ?: $this->senderName);

        $kind = match (true) {
            $isSelf && $isInternal => "Catatan internal Anda tersimpan",
            $isSelf => 'Balasan Anda terkirim',
            $isInternal => "Catatan internal dari {$authorName}",
            default => "Balasan dari {$authorName}",
        };
        $subject = "[{$t->ticket_number}] {$kind}: {$t->subject}";

        $orgName = $t->organization?->name;
        $snippet = EmailFormat::snippet($c->body);

        $preheader = match (true) {
            $isSelf && $isInternal => 'Catatan internal Anda sudah tersimpan.',
            $isSelf => 'Balasan Anda di tiket ' . ($orgName ?: 'ini') . ' sudah terkirim.',
            $isInternal => 'Catatan internal: ' . $snippet,
            default => $snippet,
        };

        $reason = $isSelf
            ? ($isInternal
                ? 'Anda menerima email ini sebagai konfirmasi catatan internal yang Anda tulis.'
                : 'Anda menerima email ini sebagai konfirmasi balasan yang Anda kirim.')
            : EmailFormat::ticketReason($notifiable, $t);

        return (new MailMessage)
            ->subject($subject)
            ->view('emails.ticket-chat', [
                'ticket' => $t,
                'comment' => $c,
                'subjectLine' => $subject,
                'authorName' => $authorName,
                'origin' => EmailFormat::senderOrigin($c->user, $orgName),
                'orgName' => $orgName,
                'isSelf' => $isSelf,
                'isInternal' => $isInternal,
                'preheader' => $preheader,
                'reason' => $reason,
                'frontendUrl' => EmailFormat::ticketUrl($t),
                'articles' => $isInternal ? [] : $this->articles($t, $c, $notifiable),
            ]);
    }

    /**
     * Artikel KB yang disisipkan di balasan publik (revisi F1). Staf Viriya butuh
     * org_id untuk membaca artikel produk milik customer (sama dengan KbArticleCard).
     *
     * @return array<int, array{title:string, product:?string, url:string}>
     */
    private function articles(Ticket $t, TicketComment $c, $notifiable): array
    {
        $base = rtrim((string) config('app.frontend_url', ''), '/') . '/portal/tutorial/';
        $orgQuery = in_array((int) ($notifiable?->master_role_id ?? 0), [1, 2], true) && $t->organization_id
            ? "?org_id={$t->organization_id}"
            : '';

        return $c->loadMissing('articles.product:id,name')->articles
            ->map(fn ($a) => [
                'title'   => (string) $a->title,
                'product' => $a->product?->name,
                'url'     => $base . rawurlencode((string) $a->slug) . $orgQuery,
            ])
            ->values()
            ->all();
    }
}
