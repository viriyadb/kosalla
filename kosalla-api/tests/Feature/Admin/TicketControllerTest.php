<?php

namespace Tests\Feature\Admin;

use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Facades\Notification;
use Maatwebsite\Excel\Facades\Excel;
use Tests\Feature\ApiTestCase;

/**
 * Feature test untuk App\Http\Controllers\Api\TicketController.
 * Route grup /api/admin dengan middleware master_role:superadmin.
 */
class TicketControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_admin_tickets(): void
    {
        $this->getJson('/api/admin/tickets')
            ->assertStatus(401);
    }

    public function test_index_lists_tickets_for_user_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'subject'         => 'Printer rusak',
        ]);

        // Tiket di organisasi lain tidak boleh muncul (scoped ke org user).
        $other = Ticket::factory()->create();

        $this->getJson('/api/admin/tickets')
            ->assertOk()
            ->assertJsonStructure(['data', 'current_page', 'total'])
            ->assertJsonFragment(['ticket_number' => $ticket->ticket_number])
            ->assertJsonMissing(['ticket_number' => $other->ticket_number]);
    }

    public function test_index_returns_422_when_user_has_no_organization(): void
    {
        $this->actingAsRole('superadmin', ['organization_id' => null]);

        $this->getJson('/api/admin/tickets')
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.']);
    }

    public function test_store_creates_ticket_with_valid_payload(): void
    {
        Notification::fake();

        $org = Organization::factory()->create();
        $user = $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $payload = [
            'subject'          => 'Aplikasi error saat login',
            'description_html' => '<p>Detail masalah</p>',
            'priority'         => 'high',
            'category'         => 'software',
        ];

        $response = $this->postJson('/api/admin/tickets', $payload)
            ->assertStatus(201)
            ->assertJsonFragment(['subject' => 'Aplikasi error saat login']);

        $this->assertDatabaseHas('tickets', [
            'organization_id' => $org->id,
            'created_by'      => $user->id,
            'subject'         => 'Aplikasi error saat login',
            'priority'        => 'high',
            'status'          => 'open',
        ]);
    }

    public function test_store_validates_required_fields(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $this->postJson('/api/admin/tickets', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['subject', 'description_html']);
    }

    public function test_show_returns_ticket_in_user_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/tickets/{$ticket->id}")
            ->assertOk()
            ->assertJsonFragment(['id' => $ticket->id]);
    }

    public function test_show_forbidden_for_ticket_of_other_organization(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('superadmin', ['organization_id' => $org->id]);

        // Tiket di organisasi berbeda → controller mengembalikan 403.
        $ticket = Ticket::factory()->create();

        $this->getJson("/api/admin/tickets/{$ticket->id}")
            ->assertStatus(403);
    }

    public function test_admin_index_lists_tickets_for_selected_organization(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/organizations/{$org->id}/tickets")
            ->assertOk()
            ->assertJsonStructure(['data', 'sla_summary' => ['total', 'open', 'closed']])
            ->assertJsonFragment(['id' => $ticket->id]);
    }

    public function test_export_report_returns_download(): void
    {
        Excel::fake();

        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();
        Ticket::factory()->create(['organization_id' => $org->id]);

        $this->getJson("/api/admin/organizations/{$org->id}/tickets/export")
            ->assertOk();
    }

    public function test_force_destroy_permanently_deletes_ticket(): void
    {
        $this->actingAsRole('superadmin');

        $ticket = Ticket::factory()->create();

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Ticket dihapus permanen',
                'id'      => $ticket->id,
            ]);

        $this->assertDatabaseMissing('tickets', ['id' => $ticket->id]);
    }

    public function test_guest_cannot_force_destroy_ticket(): void
    {
        $ticket = Ticket::factory()->create();

        $this->deleteJson("/api/admin/tickets/{$ticket->id}/force")
            ->assertStatus(401);

        $this->assertDatabaseHas('tickets', ['id' => $ticket->id]);
    }
}
