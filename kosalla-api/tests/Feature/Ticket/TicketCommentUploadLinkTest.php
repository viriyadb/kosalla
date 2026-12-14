<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\PendingUpload;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/**
 * POST /api/tickets/{ticket}/comments dengan upload_ids[] (fitur 8).
 */
class TicketCommentUploadLinkTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        Notification::fake();
    }

    private function makeTicket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create();

        return Ticket::factory()->create(array_merge(['organization_id' => $org->id], $attrs));
    }

    private function pendingFor(User $user, string $name = 'log.zip'): PendingUpload
    {
        $path = "pending-uploads/{$user->id}/" . uniqid() . '.zip';
        Storage::disk('local')->put($path, 'isi-file');

        return PendingUpload::create([
            'user_id' => $user->id,
            'original_name' => $name,
            'path' => $path,
            'mime_type' => 'application/zip',
            'size' => 8,
        ]);
    }

    public function test_reply_links_pending_uploads_and_moves_files(): void
    {
        $ticket = $this->makeTicket();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $ticket->organization_id]);
        $a = $this->pendingFor($user, 'log-aplikasi.zip');
        $b = $this->pendingFor($user, 'screenshot.png');

        $res = $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>Berikut lognya.</p>',
            'upload_ids' => [$a->id, $b->id],
        ])->assertStatus(201)
            ->assertJsonCount(2, 'attachments');

        $commentId = $res->json('id');
        $rows = TicketAttachment::where('ticket_comment_id', $commentId)->get();
        $this->assertCount(2, $rows);
        $this->assertEqualsCanonicalizing(['log-aplikasi.zip', 'screenshot.png'], $rows->pluck('original_name')->all());

        foreach ($rows as $row) {
            $this->assertSame($ticket->id, (int) $row->ticket_id);
            $this->assertSame($user->id, (int) $row->uploaded_by);
            $this->assertSame(8, (int) $row->size);
            $this->assertStringStartsWith("tickets/{$ticket->id}/comments/{$commentId}/", $row->path);
            // Revisi R3: lampiran disimpan di disk privat.
            Storage::disk(TicketAttachment::DISK)->assertExists($row->path);
        }

        $this->assertSame(0, PendingUpload::count());
        Storage::disk('local')->assertMissing($a->path);
        Storage::disk('local')->assertMissing($b->path);
    }

    public function test_cannot_link_upload_of_another_user(): void
    {
        $ticket = $this->makeTicket();
        $other = $this->userWithRole('custstaff', ['organization_id' => $ticket->organization_id]);
        $foreign = $this->pendingFor($other);
        $user = $this->actingAsRole('custstaff', ['organization_id' => $ticket->organization_id]);
        $own = $this->pendingFor($user);

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => [$own->id, $foreign->id],
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Lampiran tidak ditemukan atau sudah kedaluwarsa. Unggah ulang file itu.')
            ->assertJsonValidationErrors('upload_ids')
            // hanya id yang bermasalah, supaya browser tahu file mana yang perlu diunggah ulang
            ->assertJsonPath('missing_upload_ids', [$foreign->id]);

        $this->assertSame(0, TicketComment::where('ticket_id', $ticket->id)->count());
        $this->assertSame(0, TicketAttachment::where('ticket_id', $ticket->id)->count());
        $this->assertNotNull(PendingUpload::find($own->id));
        $this->assertNotNull(PendingUpload::find($foreign->id));
        Storage::disk('local')->assertExists($own->path);
        Storage::disk('local')->assertExists($foreign->path);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_unknown_upload_id_is_rejected(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('superadmin');

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => [999999],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('upload_ids')
            ->assertJsonPath('missing_upload_ids', [999999]);

        $this->assertSame(0, TicketComment::where('ticket_id', $ticket->id)->count());
    }

    public function test_files_plus_uploads_limited_to_five(): void
    {
        $ticket = $this->makeTicket();
        $user = $this->actingAsRole('superadmin');
        $ids = [];
        for ($i = 0; $i < 3; $i++) {
            $ids[] = $this->pendingFor($user)->id;
        }

        $this->post("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => $ids,
            'files' => [
                UploadedFile::fake()->create('a.pdf', 1),
                UploadedFile::fake()->create('b.pdf', 1),
                UploadedFile::fake()->create('c.pdf', 1),
            ],
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Maksimal 5 file per pesan.');

        $this->assertSame(0, TicketComment::where('ticket_id', $ticket->id)->count());
        $this->assertSame(3, PendingUpload::count());
    }

    public function test_more_than_five_upload_ids_rejected(): void
    {
        $ticket = $this->makeTicket();
        $this->actingAsRole('superadmin');

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => [1, 2, 3, 4, 5, 6],
        ])->assertStatus(422)->assertJsonValidationErrors('upload_ids');
    }

    public function test_custstaff_cannot_link_on_closed_ticket(): void
    {
        $ticket = $this->makeTicket(['status' => 'closed']);
        $user = $this->actingAsRole('custstaff', ['organization_id' => $ticket->organization_id]);
        $p = $this->pendingFor($user);

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => [$p->id],
        ])->assertStatus(403);

        $this->assertNotNull(PendingUpload::find($p->id));
    }

    public function test_custstaff_cannot_link_on_other_org_ticket(): void
    {
        $ticket = $this->makeTicket();
        $otherOrg = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $otherOrg->id]);
        $p = $this->pendingFor($user);

        $this->postJson("/api/tickets/{$ticket->id}/comments", [
            'body' => '<p>coba</p>',
            'upload_ids' => [$p->id],
        ])->assertStatus(403);

        $this->assertNotNull(PendingUpload::find($p->id));
        $this->assertSame(0, TicketAttachment::where('ticket_id', $ticket->id)->count());
    }

    public function test_upload_cannot_be_linked_twice(): void
    {
        $ticket = $this->makeTicket();
        $user = $this->actingAsRole('superadmin');
        $p = $this->pendingFor($user);

        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => '<p>1</p>', 'upload_ids' => [$p->id]])
            ->assertStatus(201);
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => '<p>2</p>', 'upload_ids' => [$p->id]])
            ->assertStatus(422);

        $this->assertSame(1, TicketAttachment::where('ticket_id', $ticket->id)->count());
    }

    public function test_pending_upload_is_not_listed_as_ticket_attachment(): void
    {
        $ticket = $this->makeTicket();
        $user = $this->actingAsRole('superadmin');
        $this->pendingFor($user);

        $this->getJson("/api/tickets/{$ticket->id}/attachments")
            ->assertOk()
            ->assertJsonCount(0, 'attachments');
    }
}
