<?php

namespace Tests\Feature\Admin;

use App\Models\Contract;
use App\Models\Organization;
use App\Notifications\ContractReminderNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Pengingat kontrak untuk Admin (fitur 20 fase 2). Hari ini: Selasa 1 Des 2026 (WIB). */
class ContractAttentionTest extends ApiTestCase
{
    private array $o;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-01 10:40', 'Asia/Jakarta')->utc());

        $this->o = [
            'expired'  => $this->org('PT Arta Finance', [['2025-12-01', '2026-11-20', 90]]),
            'soon'     => $this->org('PT Sinar Logistik', [['2025-12-20', '2026-12-20', 90]]),
            'reminder' => $this->org('CV Mitra Agro', [['2026-01-01', '2027-02-15', 90]]),
            'far'      => $this->org('PT Bumi Sentosa', [['2026-01-01', '2027-02-15', 30]]),          // masa pengingat 30 hari: belum
            'renewed'  => $this->org('PT Cahaya Medika', [['2025-12-01', '2026-11-25', 90], ['2026-11-26', '2027-11-25', 90]]),
            'termd'    => $this->org('PT Kencana Retail', [['2025-12-01', '2026-11-25', 90, 'terminated']]),
        ];
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function org(string $name, array $contracts): Organization
    {
        $org = Organization::factory()->create(['name' => $name]);
        foreach ($contracts as $i => $c) {
            Contract::factory()->create([
                'organization_id' => $org->id, 'contract_number' => "K-{$org->id}-{$i}",
                'start_date' => $c[0], 'end_date' => $c[1], 'reminder_days_before_end' => $c[2], 'status' => $c[3] ?? 'active',
            ]);
        }

        return $org;
    }

    public function test_attention_list_groups_per_organisation(): void
    {
        $this->actingAsRole('superadmin');

        $res = $this->getJson('/api/admin/contracts/attention')->assertOk();

        $this->assertSame(
            [['PT Arta Finance', 'expired', -11], ['PT Sinar Logistik', 'soon', 19], ['CV Mitra Agro', 'reminder', 76]],
            array_map(fn ($r) => [$r['organization']['name'], $r['group'], $r['days_left']], $res->json('data'))
        );
        $this->assertSame(['expired' => 1, 'soon' => 1, 'reminder' => 1, 'total' => 3], $res->json('counts'));
        $this->assertSame('2026-11-20', $res->json('data.0.end_date'));
        $this->assertNull($res->json('data.0.followup_status'));
    }

    public function test_followup_note_is_saved_with_who_and_when(): void
    {
        $admin = $this->actingAsRole('superadmin', ['name' => 'Admin Viriya']);
        $contract = Contract::where('organization_id', $this->o['soon']->id)->firstOrFail();

        $this->putJson("/api/admin/contracts/{$contract->id}/followup", ['status' => 'waiting_po', 'note' => 'PO dijanjikan Jumat'])
            ->assertOk()->assertJsonPath('data.followup_status', 'waiting_po');

        $row = collect($this->getJson('/api/admin/contracts/attention')->json('data'))->firstWhere('contract_id', $contract->id);
        $this->assertSame(['waiting_po', 'PO dijanjikan Jumat', 'Admin Viriya'], [$row['followup_status'], $row['followup_note'], $row['followup_by']]);
        $this->assertNotNull($row['followup_at']);
        $this->assertSame($admin->id, (int) $contract->fresh()->followup_by);
    }

    public function test_followup_validation(): void
    {
        $this->actingAsRole('superadmin');
        $contract = Contract::where('organization_id', $this->o['soon']->id)->firstOrFail();

        $this->putJson("/api/admin/contracts/{$contract->id}/followup", ['status' => 'entah'])->assertStatus(422)->assertJsonValidationErrors('status');
        $this->putJson("/api/admin/contracts/{$contract->id}/followup", ['status' => 'other'])->assertStatus(422)
            ->assertJsonPath('errors.note.0', 'Catatan wajib diisi untuk pilihan Lainnya.');
    }

    public function test_only_superadmin(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->getJson('/api/admin/contracts/attention')->assertForbidden();
    }

    public function test_monday_email_goes_to_superadmins_and_is_skipped_when_empty(): void
    {
        Notification::fake();
        $admin = $this->userWithRole('superadmin');
        $staff = $this->userWithRole('viriyastaff');

        $this->artisan('contracts:remind')->assertSuccessful();

        Notification::assertSentTo($admin, ContractReminderNotification::class, fn ($n) => count($n->rows) === 3);
        Notification::assertNotSentTo($staff, ContractReminderNotification::class);

        Contract::query()->update(['end_date' => '2030-01-01']);
        Notification::fake();
        $this->artisan('contracts:remind')->assertSuccessful();
        Notification::assertNothingSent();
    }
}
