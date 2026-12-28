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

    private function contractFor2027(): Contract
    {
        return Contract::factory()->create(['start_date' => '2027-01-01', 'end_date' => '2027-12-31']);
    }

    public function test_update_rejects_an_end_date_before_the_start_date(): void
    {
        $this->actingAsRole('superadmin');
        $c = $this->contractFor2027();

        $this->putJson("/api/admin/contracts/{$c->id}", ['start_date' => '2027-06-01', 'end_date' => '2027-05-31'])
            ->assertStatus(422)
            ->assertJsonPath('errors.end_date.0', 'Tanggal akhir tidak boleh sebelum tanggal mulai.');
        $this->assertSame('2027-12-31', $c->fresh()->end_date->toDateString());
    }

    public function test_update_of_one_date_is_compared_with_the_stored_other_date(): void
    {
        $this->actingAsRole('superadmin');
        $c = $this->contractFor2027();

        $this->putJson("/api/admin/contracts/{$c->id}", ['end_date' => '2026-12-31'])
            ->assertStatus(422)
            ->assertJsonPath('errors.end_date.0', 'Tanggal akhir tidak boleh sebelum tanggal mulai.');
        $this->putJson("/api/admin/contracts/{$c->id}", ['start_date' => '2028-01-01'])
            ->assertStatus(422)
            ->assertJsonPath('errors.start_date.0', 'Tanggal mulai tidak boleh setelah tanggal akhir.');
        $this->assertSame(
            ['2027-01-01', '2027-12-31'],
            [$c->fresh()->start_date->toDateString(), $c->fresh()->end_date->toDateString()]
        );
    }

    public function test_valid_date_updates_still_work(): void
    {
        $this->actingAsRole('superadmin');
        $c = $this->contractFor2027();
        $url = "/api/admin/contracts/{$c->id}";

        $this->putJson($url, ['end_date' => '2027-01-01'])->assertOk(); // sama dengan tanggal mulai tersimpan
        $this->putJson($url, ['start_date' => '2026-06-01'])->assertOk();
        // Keduanya pindah melewati rentang lama: dibandingkan satu sama lain, bukan dengan nilai tersimpan.
        $this->putJson($url, ['start_date' => '2029-01-01', 'end_date' => '2029-12-31'])->assertOk();
        $this->putJson($url, ['start_date' => '2025-01-01', 'end_date' => '2025-12-31'])->assertOk();
        $this->assertSame('2025-12-31', $c->fresh()->end_date->toDateString());
    }

    public function test_update_without_dates_is_not_blocked_by_old_reversed_dates(): void
    {
        $this->actingAsRole('superadmin');
        $c = Contract::factory()->create(['start_date' => '2027-12-31', 'end_date' => '2027-01-01']);

        $this->putJson("/api/admin/contracts/{$c->id}", ['status' => 'terminated'])->assertOk();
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
