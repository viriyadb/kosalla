<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

class TicketAttachmentControllerTest extends ApiTestCase
{
    private function makeTicket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create();

        return Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
        ], $attrs));
    }

    private function makeAttachment(Ticket $ticket, User $uploader, array $attrs = []): TicketAttachment
    {
        return TicketAttachment::factory()->create(array_merge([
            'ticket_id'         => $ticket->id,
            'ticket_comment_id' => null,
            'uploaded_by'       => $uploader->id,
        ], $attrs));
    }

    public function test_guest_cannot_list_attachments(): void
    {
        $ticket = $this->makeTicket();

        $this->getJson("/api/tickets/{$ticket->id}/attachments")
            ->assertStatus(401);
    }

    public function test_guest_cannot_store_attachment(): void
    {
        $ticket = $this->makeTicket();

        $this->postJson("/api/tickets/{$ticket->id}/attachments", [])
            ->assertStatus(401);
    }

    public function test_index_lists_ticket_attachments(): void
    {
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $this->makeAttachment($ticket, $user);
        $this->makeAttachment($ticket, $user);

        $this->getJson("/api/tickets/{$ticket->id}/attachments")
            ->assertOk()
            ->assertJsonStructure([
                'attachments' => [
                    ['id', 'original_name', 'mime_type', 'size', 'created_at', 'download_url'],
                ],
            ])
            ->assertJsonCount(2, 'attachments');
    }

    public function test_store_uploads_file(): void
    {
        Storage::fake('public');
        Storage::fake('local');

        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $file = UploadedFile::fake()->create('report.pdf', 150, 'application/pdf');

        $response = $this->post(
            "/api/tickets/{$ticket->id}/attachments",
            ['files' => [$file]],
            ['Accept' => 'application/json']
        )->assertStatus(201)
            ->assertJsonFragment(['original_name' => 'report.pdf']);

        $this->assertDatabaseHas('ticket_attachments', [
            'ticket_id'         => $ticket->id,
            'ticket_comment_id' => null,
            'uploaded_by'       => $user->id,
            'original_name'     => 'report.pdf',
        ]);

        $path = TicketAttachment::where('ticket_id', $ticket->id)
            ->where('original_name', 'report.pdf')
            ->value('path');

        // Revisi R3: lampiran disimpan privat, tidak di disk public.
        Storage::disk(TicketAttachment::DISK)->assertExists($path);
        Storage::disk('public')->assertMissing($path);
    }

    public function test_store_requires_at_least_one_file(): void
    {
        Storage::fake('public');
        Storage::fake('local');

        $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $this->postJson("/api/tickets/{$ticket->id}/attachments", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['files']);
    }

    public function test_store_rejects_too_many_files(): void
    {
        Storage::fake('public');
        Storage::fake('local');

        $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $files = [];
        for ($i = 0; $i < 6; $i++) {
            $files[] = UploadedFile::fake()->create("file{$i}.pdf", 50, 'application/pdf');
        }

        $this->post(
            "/api/tickets/{$ticket->id}/attachments",
            ['files' => $files],
            ['Accept' => 'application/json']
        )->assertStatus(422)
            ->assertJsonValidationErrors(['files']);
    }

    public function test_download_returns_file(): void
    {
        Storage::fake('public');
        Storage::fake('local');

        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $path = "tickets/{$ticket->id}/attachments/sample.pdf";
        Storage::disk(TicketAttachment::DISK)->put($path, 'dummy-content');

        $attachment = $this->makeAttachment($ticket, $user, [
            'path'          => $path,
            'original_name' => 'sample.pdf',
        ]);

        $this->get("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")
            ->assertOk();
    }

    public function test_download_missing_file_returns_404(): void
    {
        Storage::fake('public');
        Storage::fake('local');

        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();

        $attachment = $this->makeAttachment($ticket, $user, [
            'path' => "tickets/{$ticket->id}/attachments/does-not-exist.pdf",
        ]);

        $this->getJson("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")
            ->assertStatus(404);
    }

    public function test_download_still_serves_an_old_public_file(): void
    {
        // Revisi R3: file lama sebelum pemindahan tetap bisa diunduh.
        Storage::fake('public');
        Storage::fake('local');
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();
        $path = "tickets/{$ticket->id}/attachments/lama.pdf";
        Storage::disk('public')->put($path, 'isi-lama');
        $attachment = $this->makeAttachment($ticket, $user, ['path' => $path, 'original_name' => 'lama.pdf']);

        $res = $this->get("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")->assertOk();
        $this->assertSame('isi-lama', $res->streamedContent());
    }

    public function test_purging_an_organisation_removes_files_on_both_disks(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();
        $new = "tickets/{$ticket->id}/attachments/baru.pdf";
        $old = "tickets/{$ticket->id}/attachments/lama.pdf";
        Storage::disk(TicketAttachment::DISK)->put($new, 'x');
        Storage::disk('public')->put($old, 'y');
        $this->makeAttachment($ticket, $user, ['path' => $new]);
        $this->makeAttachment($ticket, $user, ['path' => $old]);
        Organization::findOrFail($ticket->organization_id)->delete();

        $this->deleteJson("/api/admin/organizations/{$ticket->organization_id}/force")->assertOk();

        Storage::disk(TicketAttachment::DISK)->assertMissing($new);
        Storage::disk('public')->assertMissing($old);
    }

    public function test_force_deleting_a_ticket_removes_its_files_only(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();
        $other = $this->makeTicket();
        $new = "tickets/{$ticket->id}/comments/7/baru.pdf";
        $old = "tickets/{$ticket->id}/attachments/lama.pdf";
        $kept = "tickets/{$other->id}/attachments/tetap.pdf";
        Storage::disk(TicketAttachment::DISK)->put($new, 'x');
        Storage::disk(TicketAttachment::LEGACY_DISK)->put($old, 'y');
        Storage::disk(TicketAttachment::DISK)->put($kept, 'z');
        $this->makeAttachment($ticket, $user, ['path' => $new]);
        $this->makeAttachment($ticket, $user, ['path' => $old]);
        $this->makeAttachment($other, $user, ['path' => $kept]);

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")->assertOk();

        Storage::disk(TicketAttachment::DISK)->assertMissing($new);
        Storage::disk(TicketAttachment::LEGACY_DISK)->assertMissing($old);
        Storage::disk(TicketAttachment::DISK)->assertExists($kept);
        $this->assertDatabaseMissing('ticket_attachments', ['ticket_id' => $ticket->id]);
        $this->assertDatabaseHas('ticket_attachments', ['ticket_id' => $other->id]);
    }

    public function test_files_stay_when_the_ticket_cannot_be_deleted(): void
    {
        Storage::fake('local');
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();
        $path = "tickets/{$ticket->id}/attachments/tetap.pdf";
        Storage::disk(TicketAttachment::DISK)->put($path, 'x');
        $this->makeAttachment($ticket, $user, ['path' => $path]);
        \App\Models\Ticket::deleting(fn () => throw new \RuntimeException('gagal hapus'));

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")->assertStatus(500);

        Storage::disk(TicketAttachment::DISK)->assertExists($path);
        $this->assertDatabaseHas('tickets', ['id' => $ticket->id]);
    }

    public function test_missing_file_gets_a_friendly_404(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $user = $this->actingAsRole('superadmin');
        $ticket = $this->makeTicket();
        $attachment = $this->makeAttachment($ticket, $user, ['path' => "tickets/{$ticket->id}/attachments/hilang.pdf"]);

        $this->getJson("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")
            ->assertStatus(404)->assertJsonPath('message', 'File tidak ditemukan. Mungkin sudah dihapus.');
    }
}
