<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Karakterisasi perilaku penugasan SEBELUM paket penugasan tahap 1
 * (origin/main 54da985). Tiap test di sini menggambarkan perilaku lama;
 * saat perilaku itu sengaja diubah, test-nya dipindah ke test perilaku baru.
 */
class CurrentBehaviourTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    public function test_any_viriyastaff_can_close_any_ticket(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $pic = $this->member($team);
        $stranger = $this->userWithRole('viriyastaff');
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'assigned_to' => $pic->id]);

        Sanctum::actingAs($stranger);
        $this->patchJson("/api/tickets/{$ticket->id}/close")->assertOk();

        $this->assertSame('closed', $ticket->fresh()->status);
    }

    public function test_viriyastaff_without_team_sees_all_organisations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $ticketA = Ticket::factory()->create(['organization_id' => $orgA->id]);
        Ticket::factory()->create(['organization_id' => $orgB->id]);

        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $orgA->id]);
        Sanctum::actingAs($staff);

        $total = $this->getJson('/api/portal/tickets')->assertOk()->json('total');
        $this->assertGreaterThanOrEqual(2, $total);
        $this->getJson("/api/portal/tickets/{$ticketA->id}")->assertOk();
    }
}
