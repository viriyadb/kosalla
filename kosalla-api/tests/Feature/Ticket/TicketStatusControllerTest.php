<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\ApiTestCase;

/**
 * Feature test untuk App\Http\Controllers\Api\TicketStatusController.
 *
 * Route: PATCH /api/tickets/{ticket}/status (update).
 * Middleware: auth:sanctum + master_role:viriyastaff,superadmin.
 * Otorisasi tambahan: UpdateTicketStatusRequest::authorize() memakai Spatie
 * hasAnyRole(['engineer-manager','engineer-staff','super-admin']) → user acting
 * harus di-assign salah satu role Spatie tsb agar tidak 403.
 */
class TicketStatusControllerTest extends ApiTestCase
{
    /** Siapkan role Spatie (guard 'web') + reset cache permission. */
    private function seedSpatieRoles(): void
    {
        foreach (['super-admin', 'engineer-manager', 'engineer-staff'] as $name) {
            Role::findOrCreate($name, 'web');
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function test_guest_cannot_update_ticket_status(): void
    {
        $ticket = Ticket::factory()->create();

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'in_progress'])
            ->assertStatus(401);
    }

    public function test_valid_status_change_updates_ticket(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin');

        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'open',
        ]);

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'in_progress'])
            ->assertOk()
            ->assertJsonFragment(['status' => 'in_progress']);

        $this->assertDatabaseHas('tickets', [
            'id'     => $ticket->id,
            'status' => 'in_progress',
        ]);
    }

    public function test_status_closed_sets_closed_fields(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin');

        $ticket = Ticket::factory()->create(['status' => 'open']);

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'closed'])
            ->assertOk()
            ->assertJsonFragment(['status' => 'closed']);

        $fresh = $ticket->fresh();
        $this->assertSame('closed', $fresh->status);
        $this->assertNotNull($fresh->closed_at);
        $this->assertSame($admin->id, (int) $fresh->closed_by);
    }

    public function test_closing_an_already_closed_ticket_keeps_original_close_fields(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin');

        $closer = $this->userWithRole('viriyastaff');
        $closedAt = now()->subDays(3)->startOfSecond();
        $ticket = Ticket::factory()->create([
            'status'    => 'closed',
            'closed_at' => $closedAt,
            'closed_by' => $closer->id,
        ]);

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'closed'])
            ->assertOk()
            ->assertJsonFragment(['status' => 'closed']);

        $fresh = $ticket->fresh();
        $this->assertSame($closer->id, (int) $fresh->closed_by);
        $this->assertEquals($closedAt->toDateTimeString(), $fresh->closed_at->toDateTimeString());
        $this->assertSame(0, $ticket->events()->count());
    }

    public function test_invalid_status_is_rejected(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin');

        $ticket = Ticket::factory()->create();

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'not-a-status'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }
}
