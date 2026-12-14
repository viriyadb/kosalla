<?php

namespace Tests\Feature\Penugasan;

use App\Models\SlaSetting;
use App\Models\SlaSettingChange;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E B12: riwayat perubahan pengaturan SLA. */
class SlaSettingHistoryTest extends ApiTestCase
{
    private function base(array $over = []): array
    {
        return array_merge([
            'viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 3, 'customer_unit' => 'hari',
            'business_hours' => true, 'work_days' => [1, 2, 3, 4, 5], 'work_start' => '08:00', 'work_end' => '17:00',
            'holidays' => [], 'hold_reminder_days' => 1,
        ], $over);
    }

    public function test_one_row_per_save_with_a_sentence_per_change(): void
    {
        Sanctum::actingAs($this->userWithRole('superadmin', ['name' => 'Admin Uji']));
        $this->putJson('/api/portal/sla/settings', $this->base())->assertOk();
        $before = SlaSettingChange::count();

        $this->putJson('/api/portal/sla/settings', $this->base(['viriya_value' => 8, 'work_start' => '09:00']))->assertOk();

        $this->assertSame($before + 1, SlaSettingChange::count());
        $row = SlaSettingChange::latest('id')->first();
        $this->assertSame(['Target Viriya: 4 jam → 8 jam', 'Jam kerja: 08.00–17.00 → 09.00–17.00'], array_column($row->changes, 'label'));
    }

    public function test_saving_without_changes_records_nothing(): void
    {
        Sanctum::actingAs($this->userWithRole('superadmin'));
        $this->putJson('/api/portal/sla/settings', $this->base())->assertOk();
        $before = SlaSettingChange::count();

        $this->putJson('/api/portal/sla/settings', $this->base())->assertOk();

        $this->assertSame($before, SlaSettingChange::count());
    }

    public function test_describes_every_field(): void
    {
        $lines = SlaSettingChange::describe(
            $this->base(),
            $this->base([
                'customer_value' => 5, 'business_hours' => false, 'work_days' => [1, 2, 3, 4, 5, 6],
                'holidays' => ['2026-12-25', '2026-12-31'], 'hold_reminder_days' => 2,
            ])
        );

        $this->assertSame([
            'Target customer: 3 hari → 5 hari',
            'Cara menghitung: Jam kerja → 24 jam',
            'Hari kerja: Sen–Jum → Sen–Sab',
            'Hari libur: 0 → 2 tanggal',
            'Pengingat: 1 → 2 hari kerja',
        ], array_column($lines, 'label'));
    }

    public function test_settings_show_last_editor_and_five_latest_changes_to_ceo(): void
    {
        Sanctum::actingAs($this->userWithRole('superadmin', ['name' => 'Admin Uji']));
        foreach ([5, 6, 7, 8, 9, 10] as $v) {
            $this->putJson('/api/portal/sla/settings', $this->base(['viriya_value' => $v]))->assertOk();
        }

        Sanctum::actingAs($this->userWithRole('viriyastaff', ['is_ceo' => true]));
        $data = $this->getJson('/api/portal/sla/settings')->assertOk()->json('data');

        $this->assertSame('Admin Uji', $data['updated_by_name']);
        $this->assertCount(5, $data['history']);
        $this->assertSame(['Target Viriya: 9 jam → 10 jam'], $data['history'][0]['changes']);
        $this->assertSame('Admin Uji', $data['history'][0]['by']);
    }
}
