<?php

namespace Tests\Feature\Admin;

use App\Models\Contract;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

class ContractControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_contracts(): void
    {
        $this->getJson('/api/admin/contracts')->assertStatus(401);
    }

    public function test_index_lists_contracts(): void
    {
        $this->actingAsRole('superadmin');
        Contract::factory()->create(['contract_number' => 'CTR-001']);

        $this->getJson('/api/admin/contracts')
            ->assertOk()
            ->assertJsonStructure(['data' => ['current_page', 'data' => [['id', 'contract_number']]]])
            ->assertJsonFragment(['contract_number' => 'CTR-001']);
    }

    public function test_store_creates_contract_with_defaults(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson('/api/admin/contracts', [
            'organization_id' => $org->id,
            'contract_number' => 'CTR-NEW',
            'start_date' => '2026-01-01',
            'end_date' => '2026-12-31',
        ])
            ->assertStatus(201)
            ->assertJsonPath('data.contract_number', 'CTR-NEW')
            ->assertJsonPath('data.status', 'active');

        $this->assertDatabaseHas('contracts', ['contract_number' => 'CTR-NEW', 'status' => 'active']);
    }

    public function test_store_requires_contract_number(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson('/api/admin/contracts', [
            'organization_id' => $org->id,
            'start_date' => '2026-01-01',
            'end_date' => '2026-12-31',
        ])->assertStatus(422)->assertJsonValidationErrors(['contract_number']);
    }

    public function test_show_returns_contract(): void
    {
        $this->actingAsRole('superadmin');
        $contract = Contract::factory()->create(['contract_number' => 'CTR-SHOW']);

        $this->getJson("/api/admin/contracts/{$contract->id}")
            ->assertOk()
            ->assertJsonPath('data.contract_number', 'CTR-SHOW');
    }

    public function test_update_changes_status(): void
    {
        $this->actingAsRole('superadmin');
        $contract = Contract::factory()->create(['status' => 'active']);

        $this->putJson("/api/admin/contracts/{$contract->id}", ['status' => 'terminated'])
            ->assertOk()
            ->assertJsonPath('data.status', 'terminated');
    }

    public function test_destroy_deletes_contract(): void
    {
        $this->actingAsRole('superadmin');
        $contract = Contract::factory()->create();

        $this->deleteJson("/api/admin/contracts/{$contract->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Contract deleted');

        $this->assertDatabaseMissing('contracts', ['id' => $contract->id]);
    }

    public function test_expiring_soon_lists_active_soon_to_expire(): void
    {
        $this->actingAsRole('superadmin');
        Contract::factory()->create([
            'contract_number' => 'CTR-EXP',
            'status' => 'active',
            'start_date' => now()->subDays(10)->toDateString(),
            'end_date' => now()->addDays(10)->toDateString(),
        ]);

        $this->getJson('/api/admin/contracts/expiring-soon?days=30')
            ->assertOk()
            ->assertJsonFragment(['contract_number' => 'CTR-EXP']);
    }
}
