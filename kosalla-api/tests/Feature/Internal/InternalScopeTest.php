<?php

namespace Tests\Feature\Internal;

use App\Models\Organization;
use App\Models\Ticket;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Tiket internal (fitur B): tersembunyi dari query tiket biasa, tetapi tetap
 * ditemukan lewat route binding {ticket} (akses diputuskan TicketAccessService).
 */
class InternalScopeTest extends ApiTestCase
{
    public function test_tiket_internal_tidak_muncul_di_query_biasa(): void
    {
        $org = Organization::factory()->create();
        $before = Ticket::count();
        Ticket::factory()->create(['organization_id' => $org->id]);
        Ticket::factory()->create(['organization_id' => $org->id, 'is_internal' => true]);

        $this->assertSame($before + 1, Ticket::count());
        $this->assertSame(1, Ticket::internal()->where('organization_id', $org->id)->count());
    }

    public function test_route_binding_menemukan_tiket_internal(): void
    {
        $org = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'is_internal' => true]);
        $admin = $this->userWithRole('superadmin');
        Sanctum::actingAs($admin);

        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();
    }
}
