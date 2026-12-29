<?php

namespace Tests\Feature\Portal;

use App\Models\Contract;
use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\Organization;
use App\Models\PendingUpload;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/**
 * POST /api/portal/tickets dengan upload_ids[] (fitur 8 Persentase upload).
 */
class PortalTicketUploadLinkTest extends ApiTestCase
{
    private Organization $org;

    private InventoryItem $inventory;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        Storage::fake('local');
        Storage::fake('public');

        $this->org = Organization::factory()->create();
        Contract::factory()->create([
            'organization_id' => $this->org->id,
            'status' => 'active',
            'start_date' => now()->subDay(),
            'end_date' => now()->addYear(),
        ]);
        $this->inventory = InventoryItem::factory()->create(['organization_id' => $this->org->id]);
    }

    private function customer(): User
    {
        $location = Location::factory()->create(['organization_id' => $this->org->id]);

        return $this->userWithRole('custstaff', [
            'organization_id' => $this->org->id,
            'location_id' => $location->id,
        ]);
    }

    private function pendingFor(User $user, string $name = 'log.zip'): PendingUpload
    {
        $path = "pending-uploads/{$user->id}/" . uniqid() . '.zip';
        Storage::disk('local')->put($path, 'isi');

        return PendingUpload::create([
            'user_id' => $user->id,
            'original_name' => $name,
            'path' => $path,
            'mime_type' => 'application/zip',
            'size' => 3,
        ]);
    }

    private function payload(array $extra = []): array
    {
        return array_merge([
            'subject' => 'Aplikasi error',
            'description_html' => '<p>Error saat simpan.</p>',
            'category' => 'software',
            'inventory_item_id' => $this->inventory->id,
            'priority' => 'normal',
        ], $extra);
    }

    public function test_new_ticket_links_pending_uploads_as_ticket_attachments(): void
    {
        $user = $this->customer();
        \Laravel\Sanctum\Sanctum::actingAs($user);
        $p = $this->pendingFor($user, 'log-aplikasi.zip');

        $res = $this->postJson('/api/portal/tickets', $this->payload(['upload_ids' => [$p->id]]))
            ->assertStatus(201)
            ->assertJsonPath('data.attachments_count', 1);

        $ticketId = $res->json('data.id');
        $row = TicketAttachment::where('ticket_id', $ticketId)->sole();
        $this->assertNull($row->ticket_comment_id);
        $this->assertSame('log-aplikasi.zip', $row->original_name);
        $this->assertSame($user->id, (int) $row->uploaded_by);
        $this->assertStringStartsWith("tickets/{$ticketId}/attachments/", $row->path);
        // Revisi R3: lampiran disimpan di disk privat.
        Storage::disk(\App\Models\TicketAttachment::DISK)->assertExists($row->path);
        Storage::disk('local')->assertMissing($p->path);
        $this->assertNull(PendingUpload::find($p->id));
    }

    public function test_foreign_upload_rejects_and_no_ticket_created(): void
    {
        $other = $this->customer();
        $foreign = $this->pendingFor($other);
        $user = $this->customer();
        \Laravel\Sanctum\Sanctum::actingAs($user);

        $this->postJson('/api/portal/tickets', $this->payload(['upload_ids' => [$foreign->id]]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Lampiran tidak ditemukan atau sudah kedaluwarsa. Unggah ulang file itu.')
            ->assertJsonPath('missing_upload_ids', [$foreign->id]);

        $this->assertSame(0, Ticket::where('organization_id', $this->org->id)->count());
        $this->assertNotNull(PendingUpload::find($foreign->id));
        Storage::disk('local')->assertExists($foreign->path);
    }

    public function test_more_than_five_uploads_rejected(): void
    {
        $user = $this->customer();
        \Laravel\Sanctum\Sanctum::actingAs($user);
        $ids = [];
        for ($i = 0; $i < 6; $i++) {
            $ids[] = $this->pendingFor($user)->id;
        }

        $this->postJson('/api/portal/tickets', $this->payload(['upload_ids' => $ids]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('upload_ids');

        $this->assertSame(0, Ticket::where('organization_id', $this->org->id)->count());
        $this->assertSame(6, PendingUpload::count());
    }

    public function test_ticket_without_uploads_still_works(): void
    {
        $user = $this->customer();
        \Laravel\Sanctum\Sanctum::actingAs($user);

        $this->postJson('/api/portal/tickets', $this->payload())
            ->assertStatus(201)
            ->assertJsonPath('data.attachments_count', 0);
    }
}
