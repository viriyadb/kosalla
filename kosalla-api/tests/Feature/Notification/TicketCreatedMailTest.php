<?php

namespace Tests\Feature\Notification;

use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\Organization;
use App\Models\Ticket;
use App\Notifications\TicketCreatedNotification;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

class TicketCreatedMailTest extends ApiTestCase
{
    use SanitizedEmailBodyAssertions;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test/']);
    }

    private function ticket(array $attrs = []): Ticket
    {
        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $location = Location::factory()->create(['organization_id' => $org->id, 'name' => 'Gudang Pusat']);
        $item = InventoryItem::factory()->create(['organization_id' => $org->id, 'name' => 'Oracle Database 19c']);
        $creator = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);

        return Ticket::factory()->create(array_merge([
            'organization_id' => $org->id,
            'location_id' => $location->id,
            'inventory_item_id' => $item->id,
            'created_by' => $creator->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Koneksi aplikasi putus tiap 30 menit',
            'description_html' => '<p>Sejak update kemarin aplikasi kasir putus sendiri.</p>',
            'priority' => 'high',
            'status' => 'open',
            'category' => 'General Error',
            'tagging_word' => 'koneksi, timeout',
            'requested_resolution_date' => '2026-11-24',
            'expected_date' => null,
            'created_at' => Carbon::parse('2026-11-21 02:14:03', 'UTC'),
        ], $attrs));
    }

    public function test_subject_follows_prototype_format(): void
    {
        $ticket = $this->ticket();
        $mail = (new TicketCreatedNotification($ticket))->toMail($this->userWithRole('viriyastaff'));

        $this->assertSame('[TCK-7-20261121-0012] Tiket baru: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
    }

    public function test_body_uses_design_b_in_indonesian(): void
    {
        $ticket = $this->ticket();
        $html = (string) (new TicketCreatedNotification($ticket))->toMail($this->userWithRole('viriyastaff'))->render();

        // Kop + pita + judul + pembuka
        $this->assertStringContainsString('KOSALLA', $html);
        $this->assertStringContainsString('TCK-7-20261121-0012', $html);
        $this->assertStringContainsString('background:#0f766e', $html);
        $this->assertStringContainsString('Tiket baru', $html);
        $this->assertStringContainsString('Koneksi aplikasi putus tiap 30 menit', $html);
        $this->assertStringContainsString('Hendra Gunawan</b> dari CV Mitra Agro membuat tiket baru.', $html);

        // Kotak pesan: detail masalah + inisial + waktu WIB
        $this->assertStringContainsString('Detail masalah', $html);
        $this->assertStringContainsString('21 Nov 2026, 09.14 WIB', $html);
        $this->assertStringContainsString('<p>Sejak update kemarin aplikasi kasir putus sendiri.</p>', $html);

        // Data dua kolom berlabel Indonesia, kolom kosong disembunyikan
        foreach (['Nomor tiket', 'Organisasi', 'CV Mitra Agro · Gudang Pusat', 'Produk', 'Oracle Database 19c',
            'Status', 'Open', 'Prioritas', 'Tinggi', 'Kategori', 'General Error', 'Kata kunci', 'koneksi, timeout',
            'Tanggal diminta', '24 Nov 2026'] as $text) {
            $this->assertStringContainsString($text, $html, $text);
        }
        $this->assertStringNotContainsString('Perkiraan selesai', $html);

        // Tombol selebar kartu + cadangan alamat
        $this->assertStringContainsString('href="https://kosalla.test/portal/tickets/' . $ticket->id . '"', $html);
        $this->assertStringContainsString('Buka tiket', $html);
        $this->assertStringContainsString('Tombol tidak bisa diklik?', $html);

        // Kaki
        $this->assertStringContainsString('Anda menerima email ini karena Anda staf Viriya yang menangani tiket CV Mitra Agro.', $html);
        $this->assertStringContainsString('Membalas email ini tidak masuk ke tiket, jadi balas lewat Kosalla.', $html);
        $this->assertStringContainsString('Ticketing &amp; KMS', $html);

        // Aman untuk klien email, tanpa sisa teks Inggris lama
        foreach (['<style', '<link', '<img', 'class="', 'View Ticket', 'Basic Information', 'Issue Details'] as $bad) {
            $this->assertStringNotContainsString($bad, $html, $bad);
        }
    }

    public function test_outlook_desktop_gets_fixed_600px_wrapper(): void
    {
        $ticket = $this->ticket();
        $html = (string) (new TicketCreatedNotification($ticket))->toMail($this->userWithRole('viriyastaff'))->render();

        $open = '<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->';
        $close = '<!--[if mso]></td></tr></table><![endif]-->';
        $this->assertSame(1, substr_count($html, $open));
        $this->assertSame(1, substr_count($html, $close));

        // Pembungkus Outlook mengapit kartu 600px: buka sebelum kartu, tutup setelah kaki.
        $card = strpos($html, 'max-width:600px');
        $footer = strpos($html, 'Ticketing &amp; KMS</td></tr>');
        $this->assertLessThan($card, strpos($html, $open));
        $this->assertGreaterThan($footer, strpos($html, $close));
    }

    public function test_reason_for_reporter_and_org_user(): void
    {
        $ticket = $this->ticket();

        $html = (string) (new TicketCreatedNotification($ticket))->toMail($ticket->creator)->render();
        $this->assertStringContainsString('karena Anda pelapor tiket ini.', $html);

        $orgUser = $this->userWithRole('custstaff', ['organization_id' => $ticket->organization_id]);
        $html = (string) (new TicketCreatedNotification($ticket))->toMail($orgUser)->render();
        $this->assertStringContainsString('karena Anda pengguna CV Mitra Agro.', $html);
    }

    public function test_user_text_is_escaped(): void
    {
        $ticket = $this->ticket(['subject' => '<b>Rusak</b> & mati']);
        $html = (string) (new TicketCreatedNotification($ticket))->toMail($this->userWithRole('viriyastaff'))->render();

        $this->assertStringNotContainsString('<b>Rusak</b>', $html);
        $this->assertStringContainsString('&lt;b&gt;Rusak&lt;/b&gt; &amp; mati', $html);
    }

    public function test_malicious_description_is_sanitized_when_rendered(): void
    {
        $ticket = $this->ticket(['description_html' => $this->maliciousBody()]);
        $html = (string) (new TicketCreatedNotification($ticket))->toMail($this->userWithRole('viriyastaff'))->render();

        $this->assertMaliciousBodyNeutralised($html, 'Buka tiket');
    }
}
