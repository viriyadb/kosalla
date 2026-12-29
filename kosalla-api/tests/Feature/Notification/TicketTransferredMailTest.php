<?php

namespace Tests\Feature\Notification;

use App\Models\InventoryItem;
use App\Models\Organization;
use App\Models\Ticket;
use App\Notifications\TicketTransferredNotification;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

class TicketTransferredMailTest extends ApiTestCase
{
    private function ticket(): Ticket
    {
        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $item = InventoryItem::factory()->create(['organization_id' => $org->id, 'name' => 'Oracle Database 19c']);
        $reporter = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);

        return Ticket::factory()->create([
            'organization_id' => $org->id,
            'inventory_item_id' => $item->id,
            'created_by' => $reporter->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Koneksi aplikasi putus tiap 30 menit',
            'status' => 'open',
            'priority' => 'normal',
        ]);
    }

    public function test_subject_and_body(): void
    {
        config(['app.frontend_url' => 'https://kosalla.test']);
        $ticket = $this->ticket();
        $n = new TicketTransferredNotification(
            $ticket, 'Divisi Database', 'Divisi Infrastruktur', 'Budi Santoso',
            'Masalahnya di firewall cabang, bukan database.',
            Carbon::parse('2026-11-24 04:30:00', 'UTC'),
        );
        $mail = $n->toMail($this->userWithRole('viriyastaff'));
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Dipindah ke Divisi Infrastruktur: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('Tiket dipindah ke tim Anda', $html);
        $this->assertStringContainsString('<b>Budi Santoso</b> memindahkan tiket ini dari <b>Divisi Database</b> ke <b>Divisi Infrastruktur</b>.', $html);
        $this->assertStringContainsString('Budi Santoso memindahkan tiket dari Divisi Database ke Divisi Infrastruktur.', $html);

        $this->assertStringContainsString('Alasan', $html);
        $this->assertStringContainsString('Budi Santoso · 24 Nov 2026, 11.30 WIB', $html);
        $this->assertStringContainsString('Masalahnya di firewall cabang, bukan database.', $html);

        foreach (['Nomor tiket', 'TCK-7-20261121-0012', 'Organisasi', 'CV Mitra Agro', 'Produk', 'Oracle Database 19c',
            'Status', 'Open', 'Prioritas', 'Normal', 'Pelapor', 'Hendra Gunawan'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }

        $this->assertStringContainsString('Buka tiket', $html);
        $this->assertStringContainsString('href="https://kosalla.test/portal/tickets/' . $ticket->id . '"', $html);
        $this->assertStringContainsString('Anda menerima email ini karena Anda anggota Divisi Infrastruktur.', $html);
        // Anggota tim tujuan bisa custstaff se-org: jangan janjikan "customer tidak menerima".
        $this->assertStringNotContainsString('Customer tidak menerima', $html);
    }

    public function test_note_is_escaped_and_keeps_line_breaks(): void
    {
        $n = new TicketTransferredNotification($this->ticket(), 'A', 'B', 'Budi', "<script>x</script>\nbaris dua");
        $html = (string) $n->toMail($this->userWithRole('viriyastaff'))->render();

        $this->assertStringNotContainsString('<script>x</script>', $html);
        $this->assertStringContainsString('&lt;script&gt;x&lt;/script&gt;<br />', $html);
        $this->assertStringContainsString('baris dua', $html);
    }

    public function test_transferred_at_defaults_to_now(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-01 01:55:00', 'UTC'));
        $n = new TicketTransferredNotification($this->ticket(), 'A', 'B', 'Budi', 'x');
        $html = (string) $n->toMail($this->userWithRole('viriyastaff'))->render();
        Carbon::setTestNow();

        $this->assertStringContainsString('Budi · 1 Des 2026, 08.55 WIB', $html);
    }
}
