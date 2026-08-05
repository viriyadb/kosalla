<?php

namespace Tests\Feature\Portal;

use App\Models\Contract;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalPopupControllerTest extends ApiTestCase
{
    private function activeContractFor(Organization $org, array $overrides = []): Contract
    {
        return Contract::factory()->create(array_merge([
            'organization_id' => $org->id,
            'status' => 'active',
            'start_date' => now()->subMonth()->format('Y-m-d'),
            'end_date' => now()->addMonth()->format('Y-m-d'),
        ], $overrides));
    }

    private function makeAnnouncement(array $overrides = []): int
    {
        $creator = User::factory()->create();
        $now = now();

        return DB::table('kb_announcements')->insertGetId(array_merge([
            'scope' => 'global',
            'product_id' => null,
            'title' => 'Popup Announcement',
            'body_html' => '<p>Body</p>',
            'status' => 'published',
            'starts_at' => null,
            'ends_at' => null,
            'reviewed_at' => null,
            'published_at' => $now,
            'reviewed_by' => null,
            'published_by' => $creator->id,
            'created_by' => $creator->id,
            'created_at' => $now,
            'updated_at' => $now,
        ], $overrides));
    }

    public function test_guest_cannot_get_pending_popups(): void
    {
        $this->getJson('/api/portal/popups/pending')->assertStatus(401);
    }

    public function test_pending_returns_inactive_contract_when_none(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson('/api/portal/popups/pending')
            ->assertOk()
            ->assertJsonPath('contract.active', false)
            ->assertJsonPath('items', []);
    }

    public function test_pending_returns_active_contract_and_global_announcement(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $contract = $this->activeContractFor($org);

        $this->makeAnnouncement(['title' => 'Global Popup Visible']);

        $this->getJson('/api/portal/popups/pending')
            ->assertOk()
            ->assertJsonPath('contract.active', true)
            ->assertJsonPath('contract.contract_id', $contract->id)
            ->assertJsonFragment(['type' => 'announcement', 'title' => 'Global Popup Visible']);
    }

    public function test_pending_includes_contract_alert_within_window(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Ends in ~20 days -> D30 alert.
        $contract = $this->activeContractFor($org, [
            'end_date' => now()->addDays(20)->format('Y-m-d'),
        ]);

        $this->getJson('/api/portal/popups/pending')
            ->assertOk()
            ->assertJsonPath('contract.active', true)
            ->assertJsonFragment([
                'type' => 'contract_alert',
                'contract_id' => $contract->id,
                'alert_type' => 'D30',
            ]);
    }

    public function test_dismiss_announcement_records_a_read_row(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $announcementId = $this->makeAnnouncement();

        $this->postJson("/api/portal/announcements/{$announcementId}/dismiss")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('kb_announcement_reads', [
            'announcement_id' => $announcementId,
            'user_id' => $user->id,
        ]);
        $this->assertNotNull(
            DB::table('kb_announcement_reads')
                ->where('announcement_id', $announcementId)
                ->where('user_id', $user->id)
                ->value('dismissed_at')
        );
    }

    public function test_dismiss_contract_alert_records_a_dismissal(): void
    {
        $org = Organization::factory()->create();
        $user = $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $contract = $this->activeContractFor($org);

        $this->postJson("/api/portal/contracts/{$contract->id}/dismiss", [
            'alert_type' => 'D30',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('contract_alert_dismissals', [
            'contract_id' => $contract->id,
            'user_id' => $user->id,
            'alert_type' => 'D30',
        ]);
    }

    public function test_dismiss_contract_alert_validates_alert_type(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);
        $contract = $this->activeContractFor($org);

        $this->postJson("/api/portal/contracts/{$contract->id}/dismiss", [
            'alert_type' => 'INVALID',
        ])->assertStatus(422);
    }

    public function test_guest_cannot_dismiss_contract_alert(): void
    {
        $this->postJson('/api/portal/contracts/1/dismiss', ['alert_type' => 'D30'])
            ->assertStatus(401);
    }
}
