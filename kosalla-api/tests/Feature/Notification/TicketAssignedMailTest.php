<?php

namespace Tests\Feature\Notification;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Notifications\TicketAssignedNotification;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E T16: email penugasan PIC memakai desain B. */
class TicketAssignedMailTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test/']);
    }

    private function ticket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $team = TeamGroup::factory()->create(['name' => 'Tim Database']);
        $creator = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);

        return Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
            'team_group_id' => $team->id,
            'created_by' => $creator->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Database lambat setelah update',
            'description_html' => '<p>Query lambat.</p>',
            'priority' => 'high',
            'status' => 'open',
        ], $attrs));
    }

    private function html(Ticket $t, string $audience, ?string $by = null, ?string $reason = null, ?string $newPic = null): string
    {
        return (string) (new TicketAssignedNotification($t, $audience, $by, $reason, $newPic))
            ->toMail($this->userWithRole('viriyastaff'))->render();
    }

    public function test_new_audience_uses_design_b(): void
    {
        $t = $this->ticket();
        $html = $this->html($t, 'new');

        foreach (['KOSALLA', 'Tiket ditugaskan ke Anda', 'CV Mitra Agro</b> sekarang Anda pegang sebagai PIC.',
            'Dipilih otomatis oleh sistem.', 'Detail masalah', '<p>Query lambat.</p>', 'Tinggi', 'Tim Database',
            'Hendra Gunawan', 'Buka tiket', "https://kosalla.test/portal/tickets/{$t->id}",
            'karena ditugaskan sebagai PIC tiket ini'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }
    }

    public function test_new_audience_with_actor_and_reason(): void
    {
        $html = $this->html($this->ticket(), 'new', 'Dina DBA', 'Didistribusikan PM');

        $this->assertStringContainsString('Diatur oleh <b>Dina DBA</b>', $html);
        $this->assertStringContainsString('Alasan', $html);
        $this->assertStringContainsString('Didistribusikan PM', $html);
        $this->assertStringNotContainsString('Dipilih otomatis oleh sistem.', $html);
    }

    public function test_old_audience(): void
    {
        $html = $this->html($this->ticket(), 'old', 'Dina DBA', 'Cuti', 'Andi');

        $this->assertStringContainsString('PIC dialihkan', $html);
        $this->assertStringContainsString('tidak lagi Anda pegang. PIC sekarang: <b>Andi</b>', $html);
        $this->assertStringContainsString('karena sebelumnya Anda PIC tiket ini', $html);
        $this->assertStringNotContainsString('sekarang Anda pegang', $html);
    }

    public function test_missing_division_and_description_render(): void
    {
        $html = $this->html($this->ticket(['team_group_id' => null, 'description_html' => null]), 'new');

        $this->assertStringContainsString('Tiket ditugaskan ke Anda', $html);
        $this->assertStringNotContainsString('Divisi', $html);
        $this->assertStringNotContainsString('Detail masalah', $html);
    }

    public function test_subject_unchanged(): void
    {
        $mail = (new TicketAssignedNotification($this->ticket(), 'new'))->toMail($this->userWithRole('viriyastaff'));

        $this->assertSame('[Kosalla] TCK-7-20261121-0012 | DITUGASKAN KE ANDA | subject : Database lambat setelah update', $mail->subject);
    }
}
