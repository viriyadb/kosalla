<?php

namespace Tests\Feature\Notification;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Notifications\TicketMentionNotification;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E T16: email mention memakai desain B (versi catatan internal). */
class TicketMentionMailTest extends ApiTestCase
{
    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test/']);

        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $pic = $this->userWithRole('viriyastaff', ['name' => 'Dina DBA']);
        $this->ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'assigned_to' => $pic->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Database lambat setelah update',
            'status' => 'open',
        ]);
    }

    private function html(string $body): string
    {
        $comment = TicketComment::factory()->create([
            'ticket_id' => $this->ticket->id,
            'user_id' => $this->ticket->assigned_to,
            'is_internal' => true,
            'body' => $body,
        ]);

        return (string) (new TicketMentionNotification($this->ticket, $comment, 'Dina DBA'))
            ->toMail($this->userWithRole('viriyastaff'))->render();
    }

    public function test_mention_uses_internal_design_b(): void
    {
        $html = $this->html('<p>@Bambang tolong setujui restart.</p>');

        foreach (['KOSALLA', 'Catatan internal', 'hanya untuk staf Viriya',
            'Dina DBA</b> menyebut Anda di catatan internal tiket <b>CV Mitra Agro</b>',
            'tolong setujui restart', 'catatan internal ·', 'PIC', 'Buka tiket',
            "https://kosalla.test/portal/tickets/{$this->ticket->id}", 'karena disebut (@) di tiket ini'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }
    }

    public function test_script_in_note_is_stripped(): void
    {
        $html = $this->html('<p>ok</p><script>alert(1)</script>');

        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringNotContainsString('alert(1)', $html);
    }

    public function test_subject_unchanged(): void
    {
        $comment = TicketComment::factory()->create(['ticket_id' => $this->ticket->id, 'user_id' => $this->ticket->assigned_to, 'is_internal' => true, 'body' => '<p>x</p>']);
        $mail = (new TicketMentionNotification($this->ticket, $comment, 'Dina DBA'))->toMail($this->userWithRole('viriyastaff'));

        $this->assertSame('[Kosalla] TCK-7-20261121-0012 | Dina DBA menyebut Anda di catatan internal', $mail->subject);
    }
}
