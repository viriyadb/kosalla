<?php

namespace Tests\Feature\Admin;

use App\Models\Contract;
use App\Models\Organization;
use App\Notifications\ContractReminderNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\ApiTestCase;

/**
 * Integrasi fitur 20 (pengingat kontrak) + fitur 15 (CEO): ringkasan Senin
 * juga ke CEO. CEO tidak bisa membuka /admin/contracts, jadi email CEO tanpa tautan.
 */
class ContractReminderCeoTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-01 10:40', 'Asia/Jakarta')->utc());

        $org = Organization::factory()->create(['name' => 'PT Arta Finance']);
        Contract::factory()->create([
            'organization_id' => $org->id,
            'contract_number' => 'CN-1',
            'start_date' => '2025-12-01',
            'end_date' => '2026-11-20',
            'status' => 'active',
            'reminder_days_before_end' => 90,
        ]);
    }

    public function test_monday_email_also_goes_to_active_ceo(): void
    {
        Notification::fake();
        $admin = $this->userWithRole('superadmin');
        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        $staff = $this->userWithRole('viriyastaff');
        $exCeo = $this->userWithRole('viriyastaff', ['is_ceo' => true, 'deactivated_at' => now()]);

        $this->artisan('contracts:remind')->assertSuccessful();

        Notification::assertSentTo($admin, ContractReminderNotification::class);
        Notification::assertSentTo($ceo, ContractReminderNotification::class);
        Notification::assertNotSentTo($staff, ContractReminderNotification::class);
        Notification::assertNotSentTo($exCeo, ContractReminderNotification::class);
    }

    public function test_ceo_email_has_no_admin_link_but_superadmin_email_does(): void
    {
        $admin = $this->userWithRole('superadmin');
        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        $svc = app(\App\Services\ContractAttentionService::class);
        $rows = $svc->rows();
        $n = new ContractReminderNotification($rows, $svc->counts($rows));

        $adminHtml = (string) $n->toMail($admin)->render();
        $ceoHtml = (string) $n->toMail($ceo)->render();

        $this->assertStringContainsString('Buka halaman Contracts', $adminHtml);
        $this->assertStringNotContainsString('Buka halaman Contracts', $ceoHtml);
        $this->assertStringContainsString('PT Arta Finance', $ceoHtml);
        $this->assertStringContainsString('Tindak lanjut dicatat oleh Admin Viriya', $ceoHtml);
    }
}
