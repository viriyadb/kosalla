<?php

namespace Tests\Feature\Notification;

use App\Notifications\ContractReminderNotification;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E T16: email pengingat kontrak memakai desain B. */
class ContractReminderMailTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test/']);
    }

    private function row(string $number, int $daysLeft, string $group, ?string $label = null): array
    {
        return [
            'contract_id' => crc32($number),
            'contract_number' => $number,
            'organization' => ['id' => 1, 'name' => "PT {$number}"],
            'end_date' => now()->addDays($daysLeft)->toDateString(),
            'days_left' => $daysLeft,
            'group' => $group,
            'followup_label' => $label,
            'followup_note' => null,
        ];
    }

    private function html(array $rows, string $role = 'superadmin', array $attrs = []): string
    {
        $counts = ['expired' => 0, 'soon' => 0, 'reminder' => 0, 'total' => count($rows)];
        foreach ($rows as $r) {
            $counts[$r['group']]++;
        }

        return (string) (new ContractReminderNotification($rows, $counts))
            ->toMail($this->userWithRole($role, $attrs))->render();
    }

    public function test_design_b_table(): void
    {
        $html = $this->html([$this->row('CN-2', 3, 'soon'), $this->row('CN-UJI-01', 17, 'soon', 'Sudah dihubungi')]);

        foreach (['KOSALLA', 'Pengingat kontrak', '2 kontrak perlu ditindaklanjuti', 'font-family:Consolas',
            'CN-UJI-01', '3 hari lagi', '17 hari lagi', '#be123c', '#92580a', 'Sudah dihubungi'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }
    }

    public function test_expired_row(): void
    {
        $html = $this->html([$this->row('CN-9', -4, 'expired')]);

        $this->assertStringContainsString('sudah habis 4 hari', $html);
        $this->assertStringNotContainsString('-4', $html);
    }

    public function test_admin_gets_button_ceo_does_not(): void
    {
        $rows = [$this->row('CN-2', 3, 'soon')];
        $admin = $this->html($rows);
        $ceo = $this->html($rows, 'viriyastaff', ['is_ceo' => true]);

        $this->assertStringContainsString('Buka halaman Kontrak', $admin);
        $this->assertStringContainsString('https://kosalla.test/admin/contracts', $admin);
        $this->assertStringNotContainsString('/admin/contracts', $ceo);
        $this->assertStringContainsString('Tindak lanjut dicatat oleh Admin Viriya', $ceo);
    }

    public function test_footer_reason(): void
    {
        $html = $this->html([$this->row('CN-2', 3, 'soon')]);

        $this->assertStringContainsString('terdaftar sebagai Admin atau CEO Kosalla', $html);
        $this->assertStringContainsString('jangan dibalas', $html);
    }

    /** Temuan E2E 29 Des 2026: tabel 5 kolom terpotong 164 px di HP. */
    public function test_rows_are_stacked_for_phones(): void
    {
        $html = $this->html([$this->row('CN-2', 3, 'soon')]);

        $this->assertStringNotContainsString('<th', $html);
        $this->assertStringContainsString('Tindak lanjut: Belum ada', $html);
        $this->assertStringContainsString('Buka halaman Kontrak', $html);
        $this->assertStringNotContainsString('Contracts', $html);
    }

    public function test_layout_breaks_long_words(): void
    {
        $this->assertStringContainsString('word-break:break-word', $this->html([$this->row('CN-2', 3, 'soon')]));
    }
}
