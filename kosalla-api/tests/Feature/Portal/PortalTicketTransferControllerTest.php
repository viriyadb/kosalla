<?php

namespace Tests\Feature\Portal;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Feature tests for PortalTicketTransferController.
 *
 * Routes (prefix /api/portal, middleware master_role:custstaff,viriyastaff,superadmin):
 *  - GET   transfer-targets/{ticket}       -> targets
 *  - PATCH tickets/{ticket}/transfer       -> transfer
 *
 * Authorization to transfer is enforced in TicketTransferService::canTransfer:
 *  - superadmin (role 1) -> always allowed (used here for the happy paths)
 *  - viriyastaff (role 2) -> only if team-lead of the current handling team
 *  - anyone else -> forbidden
 *
 * The ticket is created via factory with NO team_group_id / assigned_to, so the
 * "current handling team" set is empty and any active attached team is a valid
 * transfer target (as long as it has an active team-lead).
 */
class PortalTicketTransferControllerTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    /** Active team attached to $org, optionally with an active team-lead. */
    private function attachedTeam(Organization $org, bool $withLead = true): array
    {
        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);

        $lead = null;
        if ($withLead) {
            // Team Lead = staf Viriya (syarat kandidat PIC otomatis, paket penugasan).
            $lead = $this->userWithRole('viriyastaff', ['organization_id' => $org->id]);
            $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);
        }

        return [$team, $lead];
    }

    // ---------------------------------------------------------------------
    // GUEST
    // ---------------------------------------------------------------------

    public function test_guest_cannot_list_transfer_targets(): void
    {
        $ticket = Ticket::factory()->create();

        $this->getJson("/api/portal/transfer-targets/{$ticket->id}")->assertStatus(401);
    }

    public function test_guest_cannot_transfer_ticket(): void
    {
        $ticket = Ticket::factory()->create();

        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [
            'to_team_group_id' => 1,
            'note'             => 'x',
        ])->assertStatus(401);
    }

    // ---------------------------------------------------------------------
    // TARGETS
    // ---------------------------------------------------------------------

    public function test_targets_returns_attached_active_team_with_lead_flag(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        [$team] = $this->attachedTeam($org, true);

        $this->actingAsRole('superadmin');

        $this->getJson("/api/portal/transfer-targets/{$ticket->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $team->id)
            ->assertJsonPath('data.0.has_lead', true);
    }

    public function test_targets_forbidden_for_role_without_transfer_rights(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);
        $this->attachedTeam($org, true);

        // custstaff (role 3) passes the master_role middleware but canTransfer() = false.
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson("/api/portal/transfer-targets/{$ticket->id}")
            ->assertStatus(403)
            ->assertJsonPath('message', 'Anda tidak punya akses untuk tindakan ini.');
    }

    // ---------------------------------------------------------------------
    // TRANSFER — happy path
    // ---------------------------------------------------------------------

    public function test_transfer_assigns_ticket_to_target_team_lead(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'assigned_to'     => null,
        ]);

        [$team, $lead] = $this->attachedTeam($org, true);

        $this->actingAsRole('superadmin');

        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [
            'to_team_group_id' => $team->id,
            'note'             => 'Please handle this, wrong team.',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Ticket transferred')
            ->assertJsonPath('data.assigned_to', $lead->id);

        $this->assertDatabaseHas('tickets', [
            'id'          => $ticket->id,
            'assigned_to' => $lead->id,
        ]);
    }

    // ---------------------------------------------------------------------
    // TRANSFER — validation / business rules
    // ---------------------------------------------------------------------

    public function test_transfer_requires_target_team_and_note(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->actingAsRole('superadmin');

        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['to_team_group_id', 'note']);
    }

    public function test_transfer_rejects_invalid_target_team(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        $this->actingAsRole('superadmin');

        // Team id that is not attached to the ticket's organization.
        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [
            'to_team_group_id' => 999999,
            'note'             => 'invalid target',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['to_team_group_id']);
    }

    public function test_transfer_rejects_target_team_without_active_lead(): void
    {
        $org    = Organization::factory()->create();
        $ticket = Ticket::factory()->create(['organization_id' => $org->id]);

        // Attached + active team but no team-lead.
        [$team] = $this->attachedTeam($org, false);

        $this->actingAsRole('superadmin');

        $this->patchJson("/api/portal/tickets/{$ticket->id}/transfer", [
            'to_team_group_id' => $team->id,
            'note'             => 'no lead here',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['to_team_group_id']);

        // Ticket assignee unchanged.
        $this->assertDatabaseHas('tickets', [
            'id'          => $ticket->id,
            'assigned_to' => null,
        ]);
    }

    // ---------------------------------------------------------------------
    // TOMBOL LEMPAR (can_transfer di detail tiket) DAN PILIHAN ORGANISASI
    // ---------------------------------------------------------------------

    public function test_tombol_lempar_hanya_bila_ada_tim_tujuan(): void
    {
        $org = Organization::factory()->create();
        [$team, $lead] = $this->attachedTeam($org);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'team_group_id' => $team->id]);
        $url = "/api/portal/tickets/{$ticket->id}";

        // Organisasi hanya terhubung ke tim yang memegang tiket: tidak ada tujuan.
        Sanctum::actingAs($lead);
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_transfer', false);
        $this->actingAsRole('superadmin');
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_transfer', false);

        $this->attachedTeam($org);
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_transfer', true);
        Sanctum::actingAs($lead);
        $this->getJson($url)->assertOk()->assertJsonPath('data.can_transfer', true);
    }

    public function test_pilihan_organisasi_staf_hanya_yang_dipegang_timnya(): void
    {
        $milik = Organization::factory()->create();
        $lain = Organization::factory()->create();
        [, $lead] = $this->attachedTeam($milik);
        $this->attachedTeam($lain);
        $pilihan = fn () => collect($this->getJson('/api/portal/tickets')->assertOk()->json('organizations'))->pluck('id')->all();

        Sanctum::actingAs($lead);
        $this->assertSame([$milik->id], $pilihan());

        // Tanpa tim aktif: tidak ada pilihan, sama seperti daftar tiketnya.
        Sanctum::actingAs($this->userWithRole('viriyastaff', ['organization_id' => $milik->id]));
        $this->assertSame([], $pilihan());

        // CEO melihat semua organisasi.
        Sanctum::actingAs($this->userWithRole('viriyastaff', ['organization_id' => $milik->id, 'is_ceo' => true]));
        $this->assertEmpty(array_diff([$milik->id, $lain->id], $pilihan()));
    }
}
