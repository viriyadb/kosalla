<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\ApiTestCase;

/** Viriyastaff tanpa tim tidak melihat tiket (ACC 2026-11-25 (b)). */
class VisibilityTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_staff_without_team_sees_no_tickets_and_cannot_open_any(): void
    {
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $org->id]);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')->assertOk()->assertJsonPath('total', 0)->assertJsonCount(0, 'data');
        $this->getJson("/api/portal/tickets?org_id={$org->id}")->assertOk()->assertJsonPath('total', 0);
        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertForbidden();
        $this->getJson("/api/portal/tickets/{$ticket->id}/history")->assertForbidden();
    }

    public function test_inactive_membership_counts_as_no_team(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $staff = $this->member($team, 'engineer-staff', ['organization_id' => $org->id], false);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')->assertOk()->assertJsonPath('total', 0);
        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertForbidden();
    }

    public function test_staff_with_team_still_scoped_to_attached_organisations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $team = $this->division($orgA);
        $staff = $this->member($team, 'engineer-staff', ['organization_id' => $orgA->id]);
        $mine = Ticket::factory()->create(['organization_id' => $orgA->id, 'ticket_number' => 'TCK-A-1']);
        $other = Ticket::factory()->create(['organization_id' => $orgB->id, 'ticket_number' => 'TCK-B-1']);
        Sanctum::actingAs($staff);

        $this->getJson('/api/portal/tickets')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.ticket_number', 'TCK-A-1');
        $this->getJson("/api/portal/tickets/{$mine->id}")->assertOk();
        $this->getJson("/api/portal/tickets/{$other->id}")->assertForbidden();
    }

    public function test_superadmin_still_sees_everything(): void
    {
        $ticket = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $this->actingAsRole('superadmin');

        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();
    }

    /** Tiket + komentar internal + lampiran (file ada di disk palsu). */
    private function ticketWithThread(Organization $org): array
    {
        Storage::fake('public');
        Storage::fake('local');
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'status' => 'open']);
        $author = $this->userWithRole('superadmin');
        TicketComment::create([
            'ticket_id' => $ticket->id, 'user_id' => $author->id, 'is_internal' => true, 'body' => 'catatan internal',
        ]);
        Storage::disk('public')->put("tickets/{$ticket->id}/attachments/a.txt", 'isi');
        $attachment = TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => null, 'uploaded_by' => $author->id,
            'path' => "tickets/{$ticket->id}/attachments/a.txt", 'original_name' => 'a.txt',
        ]);

        return [$ticket, $attachment];
    }

    private function assertThreadForbidden(Ticket $ticket, TicketAttachment $attachment): void
    {
        $this->getJson("/api/tickets/{$ticket->id}/comments")->assertForbidden();
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'halo'])->assertForbidden();
        $this->getJson("/api/tickets/{$ticket->id}/attachments")->assertForbidden();
        $this->post("/api/tickets/{$ticket->id}/attachments", [
            'files' => [UploadedFile::fake()->create('b.txt', 1, 'text/plain')],
        ], ['Accept' => 'application/json'])->assertForbidden();
        $this->get("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")->assertForbidden();
        $this->assertSame(1, TicketComment::where('ticket_id', $ticket->id)->count());
        $this->assertSame(1, TicketAttachment::where('ticket_id', $ticket->id)->count());
    }

    public function test_staff_without_team_cannot_read_or_post_comments_and_attachments(): void
    {
        Notification::fake();
        $org = Organization::factory()->create();
        [$ticket, $attachment] = $this->ticketWithThread($org);
        Sanctum::actingAs($this->userWithRole('viriyastaff', ['organization_id' => $org->id]));

        $this->assertThreadForbidden($ticket, $attachment);
    }

    public function test_staff_of_team_not_attached_to_ticket_org_cannot_read_comments_and_attachments(): void
    {
        Notification::fake();
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staff = $this->member($this->division($orgA));
        [$ticket, $attachment] = $this->ticketWithThread($orgB);
        Sanctum::actingAs($staff);

        $this->assertThreadForbidden($ticket, $attachment);
    }

    public function test_staff_of_attached_team_can_still_use_comments_and_attachments(): void
    {
        Notification::fake();
        $org = Organization::factory()->create();
        $staff = $this->member($this->division($org));
        [$ticket, $attachment] = $this->ticketWithThread($org);
        Sanctum::actingAs($staff);

        $this->getJson("/api/tickets/{$ticket->id}/comments")->assertOk()->assertJsonCount(1, 'comments');
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'halo'])->assertCreated();
        $this->getJson("/api/tickets/{$ticket->id}/attachments")->assertOk()->assertJsonCount(1, 'attachments');
        $this->get("/api/tickets/{$ticket->id}/attachments/{$attachment->id}/download")->assertOk();
    }

    public function test_status_endpoint_requires_ticket_visibility(): void
    {
        Role::findOrCreate('engineer-staff', 'web');
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'status' => 'open']);
        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $org->id]);
        $staff->assignRole('engineer-staff');
        Sanctum::actingAs($staff);

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'in_progress'])->assertForbidden();
        $this->assertSame('open', $ticket->fresh()->status);
    }
}
