<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

class TicketCommentControllerTest extends ApiTestCase
{
    private function makeTicket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create();

        return Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
        ], $attrs));
    }

    public function test_guest_cannot_list_comments(): void
    {
        $ticket = $this->makeTicket();

        $this->getJson("/api/tickets/{$ticket->id}/comments")
            ->assertStatus(401);
    }

    public function test_guest_cannot_store_comment(): void
    {
        $ticket = $this->makeTicket();

        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'hi'])
            ->assertStatus(401);
    }

    public function test_index_lists_comments(): void
    {
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        TicketComment::factory()->create([
            'ticket_id' => $ticket->id,
            'user_id'   => $user->id,
            'body'      => 'First comment',
        ]);
        TicketComment::factory()->create([
            'ticket_id' => $ticket->id,
            'user_id'   => $user->id,
            'body'      => 'Second comment',
        ]);

        $this->getJson("/api/tickets/{$ticket->id}/comments")
            ->assertOk()
            ->assertJsonStructure([
                'comments' => [
                    ['id', 'ticket_id', 'user_id', 'is_internal', 'body', 'created_at', 'attachments'],
                ],
            ])
            ->assertJsonCount(2, 'comments');
    }

    // --- Catatan internal (fitur 13a): kunci perilaku backend yang dipakai tab FE ---

    public function test_staff_can_post_internal_note(): void
    {
        Notification::fake();
        // Superadmin: viriyastaff tanpa tim tidak melihat tiket (paket penugasan).
        $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $this->post("/api/tickets/{$ticket->id}/comments", ['body' => 'Cek firewall dulu', 'is_internal' => '1'], ['Accept' => 'application/json'])
            ->assertStatus(201);

        $this->assertDatabaseHas('ticket_comments', ['ticket_id' => $ticket->id, 'body' => 'Cek firewall dulu', 'is_internal' => true]);
    }

    public function test_custstaff_cannot_mark_comment_internal(): void
    {
        Notification::fake();
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->post("/api/tickets/{$ticket->id}/comments", ['body' => 'Coba internal', 'is_internal' => '1'], ['Accept' => 'application/json'])
            ->assertStatus(201);

        $this->assertDatabaseHas('ticket_comments', ['ticket_id' => $ticket->id, 'body' => 'Coba internal', 'is_internal' => false]);
    }

    public function test_index_hides_internal_notes_from_custstaff(): void
    {
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        $staff = $this->userWithRole('viriyastaff');
        TicketComment::factory()->create(['ticket_id' => $ticket->id, 'user_id' => $staff->id, 'body' => 'Balasan publik', 'is_internal' => false]);
        TicketComment::factory()->create(['ticket_id' => $ticket->id, 'user_id' => $staff->id, 'body' => 'Catatan rahasia', 'is_internal' => true]);

        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $this->getJson("/api/tickets/{$ticket->id}/comments")
            ->assertOk()
            ->assertJsonCount(1, 'comments')
            ->assertJsonPath('comments.0.body', 'Balasan publik');

        $this->actingAsRole('superadmin');
        $this->getJson("/api/tickets/{$ticket->id}/comments")->assertOk()->assertJsonCount(2, 'comments');
    }

    public function test_internal_note_email_goes_only_to_staff(): void
    {
        Notification::fake();
        $org = Organization::factory()->create();
        $reporter = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $reporter->id]);
        $this->actingAsRole('superadmin');

        $this->post("/api/tickets/{$ticket->id}/comments", ['body' => 'Catatan staf', 'is_internal' => '1'], ['Accept' => 'application/json'])
            ->assertStatus(201);

        Notification::assertNotSentTo($reporter, \App\Notifications\TicketChatNotification::class);
    }

    public function test_store_creates_comment(): void
    {
        Notification::fake();

        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => 'Hello world comment',
        ])
            ->assertStatus(201)
            ->assertJsonFragment(['body' => 'Hello world comment']);

        $this->assertDatabaseHas('ticket_comments', [
            'ticket_id' => $ticket->id,
            'user_id'   => $user->id,
            'body'      => 'Hello world comment',
        ]);
    }

    public function test_store_requires_body(): void
    {
        Notification::fake();

        $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $this->postJson("/api/tickets/{$ticket->id}/comments", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['body']);
    }

    public function test_store_accepts_file_attachments(): void
    {
        Notification::fake();
        Storage::fake('public');
        Storage::fake('local');

        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $file = UploadedFile::fake()->create('note.pdf', 120, 'application/pdf');

        $this->post(
            "/api/tickets/{$ticket->id}/comments",
            ['body' => 'With attachment', 'files' => [$file]],
            ['Accept' => 'application/json']
        )->assertStatus(201);

        $this->assertDatabaseHas('ticket_comments', [
            'ticket_id' => $ticket->id,
            'body'      => 'With attachment',
        ]);

        $this->assertDatabaseHas('ticket_attachments', [
            'ticket_id'     => $ticket->id,
            'uploaded_by'   => $user->id,
            'original_name' => 'note.pdf',
        ]);
    }
}
