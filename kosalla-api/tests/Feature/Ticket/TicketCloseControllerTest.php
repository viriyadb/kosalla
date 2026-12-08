<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\ApiTestCase;

/**
 * Feature test untuk App\Http\Controllers\Api\TicketCloseController.
 *
 * Route: PATCH /api/tickets/{ticket}/close (close).
 * Middleware: auth:sanctum + master_role:viriyastaff,superadmin.
 * close() men-set status=closed, closed_at=now, closed_by=user id lalu
 * mengirim notifikasi (di-fake dalam test).
 */
class TicketCloseControllerTest extends ApiTestCase
{
    public function test_guest_cannot_close_ticket(): void
    {
        $ticket = Ticket::factory()->create();

        $this->patchJson("/api/tickets/{$ticket->id}/close")
            ->assertStatus(401);
    }

    public function test_close_sets_ticket_to_closed(): void
    {
        Notification::fake();

        $org = Organization::factory()->create();
        $admin = $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'open',
        ]);

        $this->patchJson("/api/tickets/{$ticket->id}/close")
            ->assertOk()
            ->assertJsonFragment([
                'ok'      => true,
                'message' => 'Ticket berhasil di-close.',
            ]);

        $fresh = $ticket->fresh();
        $this->assertSame('closed', $fresh->status);
        $this->assertNotNull($fresh->closed_at);
        $this->assertSame($admin->id, (int) $fresh->closed_by);
    }

    public function test_close_is_idempotent_when_already_closed(): void
    {
        Notification::fake();

        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'closed',
        ]);

        $this->patchJson("/api/tickets/{$ticket->id}/close")
            ->assertOk()
            ->assertJsonFragment([
                'ok'      => true,
                'message' => 'Tiket ini sudah ditutup.',
            ]);
    }
}
