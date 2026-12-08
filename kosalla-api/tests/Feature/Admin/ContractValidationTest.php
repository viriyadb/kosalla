<?php

namespace Tests\Feature\Admin;

use App\Models\Contract;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

/** Form kontrak Admin: pesan yang mudah dimengerti, bukan error database. */
class ContractValidationTest extends ApiTestCase
{
    private function payload(Organization $org, array $over = []): array
    {
        return $over + [
            'organization_id' => $org->id,
            'contract_number' => 'CN-2',
            'start_date'      => '2027-01-02',
            'end_date'        => '2027-05-03',
        ];
    }

    public function test_duplicate_contract_number_in_the_same_organisation_gets_a_clear_message(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        Contract::factory()->create(['organization_id' => $org->id, 'contract_number' => 'CN-2']);

        $this->postJson('/api/admin/contracts', $this->payload($org))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Nomor kontrak CN-2 sudah dipakai di organisasi ini. Pakai nomor lain.');
    }

    public function test_same_number_in_another_organisation_is_fine(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        Contract::factory()->create(['organization_id' => Organization::factory()->create()->id, 'contract_number' => 'CN-2']);

        $this->postJson('/api/admin/contracts', $this->payload($org))->assertCreated();
    }

    public function test_update_keeps_its_own_number_but_not_another_ones(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $a = Contract::factory()->create(['organization_id' => $org->id, 'contract_number' => 'CN-1']);
        Contract::factory()->create(['organization_id' => $org->id, 'contract_number' => 'CN-2']);

        $this->putJson("/api/admin/contracts/{$a->id}", ['contract_number' => 'CN-1', 'notes' => 'ok'])->assertOk();
        $this->putJson("/api/admin/contracts/{$a->id}", ['contract_number' => 'CN-2'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Nomor kontrak CN-2 sudah dipakai di organisasi ini. Pakai nomor lain.');
    }

    public function test_other_messages_are_in_indonesian(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson('/api/admin/contracts', ['organization_id' => $org->id])
            ->assertStatus(422)
            ->assertJsonPath('errors.contract_number.0', 'Nomor kontrak wajib diisi.')
            ->assertJsonPath('errors.start_date.0', 'Tanggal mulai wajib diisi.')
            ->assertJsonPath('errors.end_date.0', 'Tanggal akhir wajib diisi.');
        $this->postJson('/api/admin/contracts', $this->payload($org, ['contract_number' => 'X', 'end_date' => '2026-01-01']))
            ->assertJsonPath('errors.end_date.0', 'Tanggal akhir tidak boleh sebelum tanggal mulai.');
    }
}
