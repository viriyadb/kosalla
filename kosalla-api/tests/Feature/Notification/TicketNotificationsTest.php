<?php

namespace Tests\Feature\Notification;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Notifications\TicketAssignedNotification;
use App\Notifications\TicketChatNotification;
use App\Notifications\TicketClosedNotification;
use App\Notifications\TicketCommentNotification;
use App\Notifications\TicketCreatedNotification;
use App\Notifications\TicketTransferredNotification;
use Illuminate\Notifications\Messages\MailMessage;
use Tests\Feature\ApiTestCase;

class TicketNotificationsTest extends ApiTestCase
{
    private function ticket(): Ticket
    {
        return Ticket::factory()->create(['subject' => 'Printer rusak']);
    }

    private function notifiable(): User
    {
        return User::factory()->create();
    }

    private function assertMail(MailMessage $mail): void
    {
        $this->assertInstanceOf(MailMessage::class, $mail);
        $this->assertNotEmpty($mail->subject);
    }

    public function test_ticket_created_notification(): void
    {
        $n = new TicketCreatedNotification($this->ticket());
        $this->assertSame(['mail'], $n->via($this->notifiable()));
        $this->assertMail($n->toMail($this->notifiable()));
    }

    public function test_ticket_closed_notification(): void
    {
        $n = new TicketClosedNotification($this->ticket(), 'Budi');
        $this->assertSame(['mail'], $n->via($this->notifiable()));
        $this->assertMail($n->toMail($this->notifiable()));
    }

    public function test_ticket_comment_notification(): void
    {
        $ticket = $this->ticket();
        $comment = TicketComment::factory()->create(['ticket_id' => $ticket->id]);

        $n = new TicketCommentNotification($ticket, $comment);
        $this->assertSame(['mail'], $n->via($this->notifiable()));
        $this->assertMail($n->toMail($this->notifiable()));
    }

    public function test_ticket_chat_notification(): void
    {
        $ticket = $this->ticket();
        $comment = TicketComment::factory()->create(['ticket_id' => $ticket->id]);

        $n = new TicketChatNotification($ticket, $comment, 'Sender Name');
        $this->assertSame(['mail'], $n->via($this->notifiable()));
        $this->assertMail($n->toMail($this->notifiable()));
    }

    public function test_ticket_transferred_notification(): void
    {
        $n = new TicketTransferredNotification($this->ticket(), 'Team A', 'Team B', 'Admin', 'Alasan transfer');
        $this->assertSame(['mail'], $n->via($this->notifiable()));
        $this->assertMail($n->toMail($this->notifiable()));
    }

    public function test_ticket_assigned_notification_for_new_and_old_pic(): void
    {
        $new = new TicketAssignedNotification($this->ticket(), 'new', 'Budi Santoso', 'Cuti');
        $this->assertSame(['mail'], $new->via($this->notifiable()));
        $mail = $new->toMail($this->notifiable());
        $this->assertMail($mail);
        $this->assertStringContainsString('DITUGASKAN KE ANDA', $mail->subject);
        $html = view($mail->view, $mail->viewData)->render();
        $this->assertStringContainsString('ditugaskan ke Anda', $html);
        $this->assertStringContainsString('Budi Santoso', $html);

        $old = (new TicketAssignedNotification($this->ticket(), 'old', 'Budi Santoso', 'Cuti', 'Andi Pratama'))
            ->toMail($this->notifiable());
        $this->assertStringContainsString('PIC DIALIHKAN', $old->subject);
        $this->assertStringContainsString('Andi Pratama', view($old->view, $old->viewData)->render());

        $sweep = (new TicketAssignedNotification($this->ticket(), 'new'))->toMail($this->notifiable());
        $this->assertStringContainsString('Dipilih otomatis oleh sistem', view($sweep->view, $sweep->viewData)->render());
    }
}
