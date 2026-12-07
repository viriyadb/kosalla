<?php

namespace Tests\Feature\Notification;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Notifications\TicketClosedNotification;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

class TicketClosedMailTest extends ApiTestCase
{
    use SanitizedEmailBodyAssertions;

    private Ticket $ticket;
    private User $reporter;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test']);

        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $this->reporter = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);
        $this->staff = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);

        $this->ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by' => $this->reporter->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Koneksi aplikasi putus tiap 30 menit',
            'status' => 'closed',
            'created_at' => Carbon::parse('2026-11-21 02:14:03', 'UTC'),
            'closed_at' => Carbon::parse('2026-11-25 08:20:00', 'UTC'),
            'closed_by' => $this->staff->id,
        ]);
    }

    private function comment(User $author, string $body, bool $internal, string $atUtc): void
    {
        $c = TicketComment::factory()->create([
            'ticket_id' => $this->ticket->id,
            'user_id' => $author->id,
            'body' => $body,
            'is_internal' => $internal,
        ]);
        $c->forceFill(['created_at' => Carbon::parse($atUtc, 'UTC')])->save();
    }

    public function test_subject_and_body(): void
    {
        $this->comment($this->reporter, '<p>Masih putus.</p>', false, '2026-11-24 01:00:00');
        $this->comment($this->staff, '<p>Keepalive sudah kami set 300 detik.</p>', false, '2026-11-25 08:05:00');

        $mail = (new TicketClosedNotification($this->ticket, 'Andi Pratama'))->toMail($this->reporter);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Tiket ditutup: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('Tiket ditutup', $html);
        $this->assertStringContainsString('Tiket ini sudah ditutup oleh <b>Andi Pratama</b> pada 25 Nov 2026, 15.20 WIB.', $html);
        $this->assertStringContainsString('Tiket ditutup oleh Andi Pratama. Lama penanganan 4 hari 6 jam.', $html);

        $this->assertStringContainsString('Pesan terakhir dari Andi Pratama', $html);
        $this->assertStringContainsString('Viriya · 25 Nov 2026, 15.05 WIB', $html);
        $this->assertStringContainsString('<p>Keepalive sudah kami set 300 detik.</p>', $html);
        $this->assertStringNotContainsString('Masih putus.', $html);

        $this->assertStringContainsString('Closed', $html);
        $this->assertStringContainsString('21 Nov 2026, 09.14 WIB oleh Hendra Gunawan', $html);
        $this->assertStringContainsString('Lama penanganan', $html);
        $this->assertStringContainsString('4 hari 6 jam', $html);

        $this->assertStringContainsString('Lihat tiket', $html);
        $this->assertStringContainsString('href="https://kosalla.test/portal/tickets/' . $this->ticket->id . '"', $html);
        $this->assertStringContainsString('Masalahnya muncul lagi? Buat tiket baru dan sebutkan nomor <b>TCK-7-20261121-0012</b>.', $html);
        $this->assertStringContainsString('karena Anda pelapor tiket ini.', $html);
    }

    public function test_internal_note_never_shown_as_last_message(): void
    {
        $this->comment($this->staff, '<p>Solusi untuk customer.</p>', false, '2026-11-25 08:05:00');
        $this->comment($this->staff, '<p>RAHASIA-INTERNAL jangan bocor</p>', true, '2026-11-25 08:15:00');

        $html = (string) (new TicketClosedNotification($this->ticket, 'Andi Pratama'))->toMail($this->reporter)->render();

        $this->assertStringContainsString('Solusi untuk customer.', $html);
        $this->assertStringNotContainsString('RAHASIA-INTERNAL', $html);
        $this->assertStringNotContainsString('Catatan internal', $html);
        $this->assertStringNotContainsString('catatan internal', $html);
    }

    public function test_without_public_message_and_without_closer(): void
    {
        $this->comment($this->staff, '<p>RAHASIA-INTERNAL</p>', true, '2026-11-25 08:15:00');

        $html = (string) (new TicketClosedNotification($this->ticket, null))->toMail($this->reporter)->render();

        $this->assertStringContainsString('Tiket ini sudah ditutup pada 25 Nov 2026, 15.20 WIB.', $html);
        $this->assertStringNotContainsString('Pesan terakhir dari', $html);
        $this->assertStringNotContainsString('RAHASIA-INTERNAL', $html);
    }

    public function test_malicious_last_message_is_sanitized_when_rendered(): void
    {
        $this->comment($this->staff, $this->maliciousBody(), false, '2026-11-25 08:05:00');

        $html = (string) (new TicketClosedNotification($this->ticket, 'Andi Pratama'))->toMail($this->reporter)->render();

        $this->assertMaliciousBodyNeutralised($html, 'Lihat tiket');
    }
}
