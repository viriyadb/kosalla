<?php

namespace Tests\Feature\Notification;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Notifications\TicketChatNotification;
use App\Models\MasterProduct;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class TicketChatMailTest extends ApiTestCase
{
    use SanitizedEmailBodyAssertions;

    private Ticket $ticket;
    private User $reporter;
    private User $staff;
    private User $pic;

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.frontend_url' => 'https://kosalla.test']);

        $org = Organization::factory()->create(['name' => 'CV Mitra Agro']);
        $this->reporter = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);
        $this->staff = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);
        $this->pic = $this->userWithRole('viriyastaff', ['name' => 'Sari Wulandari']);

        $this->ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by' => $this->reporter->id,
            'assigned_to' => $this->pic->id,
            'ticket_number' => 'TCK-7-20261121-0012',
            'subject' => 'Koneksi aplikasi putus tiap 30 menit',
            'status' => 'open',
        ]);
    }

    private function comment(User $author, string $body, bool $internal = false): TicketComment
    {
        $c = TicketComment::factory()->create([
            'ticket_id' => $this->ticket->id,
            'user_id' => $author->id,
            'body' => $body,
            'is_internal' => $internal,
        ]);
        $c->forceFill(['created_at' => Carbon::parse('2026-11-21 03:02:41', 'UTC')])->save();

        return $c;
    }

    private function mail(TicketComment $c, User $to, string $sender = 'Nama Lama')
    {
        return (new TicketChatNotification($this->ticket, $c, $sender))->toMail($to);
    }

    public function test_public_reply_from_staff_to_customer(): void
    {
        $c = $this->comment($this->staff, '<p>Baik Pak, mohon dikirim log aplikasi.</p>');
        $mail = $this->mail($c, $this->reporter);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Balasan dari Andi Pratama: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('KOSALLA', $html);
        $this->assertStringContainsString('TCK-7-20261121-0012', $html);
        $this->assertStringContainsString('Balasan baru', $html);
        $this->assertStringContainsString('Andi Pratama</b> dari Viriya membalas tiket ini.', $html);
        $this->assertStringContainsString('>AP<', $html);
        $this->assertStringContainsString('Viriya · 21 Nov 2026, 10.02 WIB', $html);
        $this->assertStringContainsString('<p>Baik Pak, mohon dikirim log aplikasi.</p>', $html);
        $this->assertStringContainsString('PIC', $html);
        $this->assertStringContainsString('Sari Wulandari', $html);
        $this->assertStringContainsString('Balas di Kosalla', $html);
        $this->assertStringContainsString('href="https://kosalla.test/portal/tickets/' . $this->ticket->id . '"', $html);
        $this->assertStringContainsString('karena Anda pelapor tiket ini.', $html);
        $this->assertStringContainsString('Email otomatis dari Kosalla. Membalas email ini tidak masuk ke tiket, jadi balas lewat Kosalla.', $html);
        $this->assertStringNotContainsString('jangan dibalas', $html);
        // preheader = cuplikan balasan
        $this->assertStringContainsString('Baik Pak, mohon dikirim log aplikasi.</span>', $html);

        // Balasan publik tidak boleh tampak seperti catatan internal.
        $this->assertStringNotContainsString('Catatan internal', $html);
        $this->assertStringNotContainsString('#fffbeb', $html);
        $this->assertStringNotContainsString('View Ticket', $html);
    }

    public function test_public_reply_from_customer_shows_customer_org(): void
    {
        $c = $this->comment($this->reporter, '<p>Log terlampir.</p>');
        $mail = $this->mail($c, $this->pic);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Balasan dari Hendra Gunawan: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('Hendra Gunawan</b> dari CV Mitra Agro membalas tiket ini.', $html);
        $this->assertStringContainsString('CV Mitra Agro · 21 Nov 2026, 10.02 WIB', $html);
        $this->assertStringContainsString('karena Anda PIC tiket ini.', $html);
    }

    public function test_internal_note_has_own_look(): void
    {
        $c = $this->comment($this->staff, '<p>Cek timeout firewall dulu.</p>', true);
        $mail = $this->mail($c, $this->pic);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Catatan internal dari Andi Pratama: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('<b>Catatan internal</b> · hanya untuk staf Viriya. Customer tidak menerima email ini.', $html);
        $this->assertStringContainsString('background:#fffbeb', $html);
        $this->assertStringContainsString('Andi Pratama</b> menulis catatan internal di tiket CV Mitra Agro.', $html);
        $this->assertStringContainsString('catatan internal · 21 Nov 2026, 10.02 WIB', $html);
        $this->assertStringContainsString('<p>Cek timeout firewall dulu.</p>', $html);
        $this->assertStringContainsString('Catatan internal: Cek timeout firewall dulu.</span>', $html);
        $this->assertStringContainsString('Buka tiket', $html);
        $this->assertStringNotContainsString('Balas di Kosalla', $html);
        $this->assertStringNotContainsString('Balasan baru', $html);
    }

    public function test_confirmation_to_staff_who_replied(): void
    {
        $c = $this->comment($this->staff, '<p>Baik Pak.</p>');
        $mail = $this->mail($c, $this->staff);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Balasan Anda terkirim: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('Balasan terkirim', $html);
        $this->assertStringContainsString('Balasan Anda di tiket <b>CV Mitra Agro</b> sudah terkirim ke customer.', $html);
        $this->assertStringContainsString('Anda · 21 Nov 2026, 10.02 WIB', $html);
        $this->assertStringContainsString('Pelapor', $html);
        $this->assertStringContainsString('Hendra Gunawan', $html);
        $this->assertStringContainsString('Anda menerima email ini sebagai konfirmasi balasan yang Anda kirim.', $html);
        $this->assertStringNotContainsString('Catatan internal', $html);
    }

    public function test_confirmation_to_staff_who_wrote_internal_note(): void
    {
        $c = $this->comment($this->staff, '<p>Catatan saya.</p>', true);
        $mail = $this->mail($c, $this->staff);
        $html = (string) $mail->render();

        $this->assertSame('[TCK-7-20261121-0012] Catatan internal Anda tersimpan: Koneksi aplikasi putus tiap 30 menit', $mail->subject);
        $this->assertStringContainsString('<b>Catatan internal</b> · hanya untuk staf Viriya.', $html);
        $this->assertStringContainsString('Catatan internal Anda di tiket <b>CV Mitra Agro</b> sudah tersimpan.', $html);
        $this->assertStringContainsString('Anda menerima email ini sebagai konfirmasi catatan internal yang Anda tulis.', $html);
        $this->assertStringNotContainsString('terkirim ke customer', $html);
    }

    public function test_names_and_subject_are_escaped(): void
    {
        $this->ticket->update(['subject' => '<script>x</script>']);
        $this->staff->update(['name' => '<i>Andi</i>']);
        $c = $this->comment($this->staff, '<p>ok</p>');
        $html = (string) $this->mail($c, $this->reporter)->render();

        $this->assertStringNotContainsString('<script>x</script>', $html);
        $this->assertStringNotContainsString('<i>Andi</i>', $html);
        $this->assertStringContainsString('&lt;i&gt;Andi&lt;/i&gt;', $html);
    }

    public function test_malicious_body_is_sanitized_when_rendered(): void
    {
        $cases = [
            [$this->reporter, false, 'Balas di Kosalla'],
            [$this->pic, true, 'Buka tiket'],
        ];
        foreach ($cases as [$to, $internal, $next]) {
            $c = $this->comment($this->staff, $this->maliciousBody(), $internal);
            $html = (string) $this->mail($c, $to)->render();

            $this->assertMaliciousBodyNeutralised($html, $next);
        }
    }

    // --- F1 (revisi pasca-E2E): artikel KB yang disisipkan ikut di email balasan ---

    private function attachArticles(TicketComment $c, array $slugs): array
    {
        $product = MasterProduct::factory()->create(['name' => 'Oracle Database']);
        $ids = [];
        foreach ($slugs as $title => $slug) {
            $id = DB::table('kb_articles')->insertGetId([
                'product_id' => $product->id, 'title' => $title, 'slug' => $slug, 'body_html' => '<p>x</p>',
                'status' => 'published', 'published_at' => now(), 'created_by' => $this->staff->id,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('ticket_comment_articles')->insert([
                'ticket_id' => $this->ticket->id, 'ticket_comment_id' => $c->id, 'kb_article_id' => $id,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $ids[] = $id;
        }

        return $ids;
    }

    public function test_public_reply_lists_attached_articles(): void
    {
        $c = $this->comment($this->staff, '<p>Silakan baca panduan berikut.</p>');
        $this->attachArticles($c, ['Cara membangun ulang indeks' => 'bangun-ulang-indeks', 'Laporan lambat: cek awal' => 'cek-laporan']);
        $html = (string) $this->mail($c, $this->reporter)->render();

        $this->assertStringContainsString('Artikel yang dilampirkan', $html);
        $this->assertStringContainsString('Cara membangun ulang indeks', $html);
        $this->assertStringContainsString('Laporan lambat: cek awal', $html);
        $this->assertStringContainsString('Knowledge Base · Oracle Database', $html);
        $this->assertStringContainsString('href="https://kosalla.test/portal/tutorial/bangun-ulang-indeks"', $html);
        $this->assertStringContainsString('href="https://kosalla.test/portal/tutorial/cek-laporan"', $html);
    }

    public function test_staff_recipient_link_has_org_id(): void
    {
        $c = $this->comment($this->staff, '<p>Panduan.</p>');
        $this->attachArticles($c, ['Cara membangun ulang indeks' => 'bangun-ulang-indeks']);
        $html = (string) $this->mail($c, $this->pic)->render();

        $this->assertStringContainsString("portal/tutorial/bangun-ulang-indeks?org_id={$this->ticket->organization_id}", $html);
    }

    public function test_no_articles_no_box(): void
    {
        $c = $this->comment($this->staff, '<p>Tanpa artikel.</p>');

        $this->assertStringNotContainsString('Artikel yang dilampirkan', (string) $this->mail($c, $this->reporter)->render());
    }

    public function test_deleted_article_skipped(): void
    {
        $c = $this->comment($this->staff, '<p>Panduan.</p>');
        [$id] = $this->attachArticles($c, ['Artikel lama' => 'artikel-lama']);
        DB::table('kb_articles')->where('id', $id)->delete();
        $html = (string) $this->mail($c->fresh(), $this->reporter)->render();

        $this->assertStringContainsString('Panduan.', $html);
        $this->assertStringNotContainsString('Artikel yang dilampirkan', $html);
    }
}
