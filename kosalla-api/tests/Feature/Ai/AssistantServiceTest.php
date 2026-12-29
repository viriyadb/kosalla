<?php

namespace Tests\Feature\Ai;

use App\Models\AiUsageDaily;
use App\Models\AssistantConversation;
use App\Models\AssistantMessage;
use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Ticket;
use App\Services\Ai\AiBusy;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\AssistantNotAllowed;
use App\Services\Ai\AssistantPrompts;
use App\Services\Ai\AssistantService;
use App\Services\Ai\Fake\FakeDocumentReader;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 4: otak Asisten (penyaring → konteks → penjawab → simpan). */
class AssistantServiceTest extends ApiTestCase
{
    use AssistantFixtures;

    private AssistantService $svc;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->svc = app(AssistantService::class);
    }

    private function conv(): AssistantConversation
    {
        return $this->svc->start($this->customer);
    }

    private function document(string $text, string $audience, string $name): void
    {
        app(FakeDocumentReader::class)->pages = [['page' => 3, 'text' => $text]];
        app(AiDocumentStore::class)->create(
            UploadedFile::fake()->create($name, 10, 'application/pdf'),
            $this->product->id, null, $audience, $this->userWithRole('superadmin'),
        );
    }

    private function usage(): ?AiUsageDaily
    {
        return AiUsageDaily::where('organization_id', $this->org->id)->where('feature', 'assistant')->first();
    }

    public function test_answers_from_context_with_sources(): void
    {
        $this->document('Restart layanan dengan menu Layanan lalu Mulai ulang.', 'customer', 'panduan.pdf');
        $c = $this->conv();
        $this->aiReplies('lanjut', "Silakan buka menu Layanan.\nSumber: panduan.pdf hlm. 3");

        $m = $this->svc->reply($c, 'Bagaimana restart layanan?');

        $this->assertSame('assistant', $m->role);
        $this->assertSame('Silakan buka menu Layanan.', $m->content);
        $this->assertSame([['type' => 'document', 'title' => 'panduan.pdf', 'page' => 3]], $m->sources);
        $this->assertFalse($m->unanswered);
        $this->assertSame(['user', 'assistant'], $c->messages()->pluck('role')->all());
        $this->assertNull($c->fresh()->outcome);
        $this->assertSame(1, $this->usage()->count);
        $answerCall = $this->chat->calls[1];
        $this->assertSame(AssistantPrompts::ANSWER, $answerCall['messages'][0]['content']);
        $this->assertStringContainsString('<konteks>', $answerCall['messages'][1]['content']);
        $this->assertStringContainsString('Pertanyaan terakhir customer: Bagaimana restart layanan?', $answerCall['messages'][1]['content']);
    }

    public function test_marker_at_start_is_stripped_and_marks_unanswered(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, informasinya belum tersedia.");

        $m = $this->svc->reply($c, 'Kenapa lisensi habis?');

        $this->assertSame('Maaf, informasinya belum tersedia.', $m->content);
        $this->assertTrue($m->unanswered);
        $this->assertSame([], $m->sources);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
        $this->assertTrue($c->fresh()->offerTicket());
        $this->assertSame(1, $this->usage()->unanswered);
    }

    public function test_marker_in_middle_is_not_unanswered_but_never_shown(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', "Jawaban biasa.\n\n[[BELUM_TERJAWAB]]\n\nLangkah 1.");

        $m = $this->svc->reply($c, 'Tanya');

        $this->assertFalse($m->unanswered);
        $this->assertSame("Jawaban biasa.\n\nLangkah 1.", $m->content);
        $this->assertNull($c->fresh()->outcome);
    }

    public function test_model_written_sources_line_is_removed(): void
    {
        $this->document('Restart layanan lewat menu Layanan.', 'customer', 'panduan.pdf');
        $c = $this->conv();
        $this->aiReplies('lanjut', "Buka menu Layanan.\n\nSumber: Panduan, hlm. 1-2");

        $m = $this->svc->reply($c, 'Bagaimana restart layanan?');

        $this->assertSame('Buka menu Layanan.', $m->content);
        $this->assertSame([['type' => 'document', 'title' => 'panduan.pdf', 'page' => 3]], $m->sources);
    }

    public function test_answerer_refusal_is_treated_as_blocked(): void
    {
        $this->document('Panduan umum.', 'customer', 'panduan.pdf');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Maaf, Sala hanya dapat membantu seputar produk dan layanan Viriya yang Anda gunakan.');

        $m = $this->svc->reply($c, 'Di mana server backup kami?');

        $this->assertTrue($m->blocked);
        $this->assertSame(AssistantPrompts::BLOCKED_REPLY, $m->content);
        $this->assertEmpty($m->sources);
        $this->assertSame('luar_lingkup', $c->fresh()->outcome);
    }

    public function test_answer_prompt_forbids_sources_and_system_error_wording(): void
    {
        $this->assertStringNotContainsString('Tutup dengan baris "Sumber:"', AssistantPrompts::ANSWER);
        $this->assertStringContainsString('Jangan menulis daftar sumber', AssistantPrompts::ANSWER);
        $this->assertStringContainsString('kesalahan sistem', AssistantPrompts::ANSWER);
    }

    public function test_guard_block_returns_fixed_reply_without_answer_call(): void
    {
        $c = $this->conv();
        $this->aiReplies('luar_lingkup');

        $m = $this->svc->reply($c, 'Buatkan puisi');

        $this->assertCount(1, $this->chat->calls);
        $this->assertTrue($m->blocked);
        $this->assertSame(AssistantPrompts::BLOCKED_REPLY, $m->content);
        $this->assertSame('luar_lingkup', $c->fresh()->outcome);
        $this->assertNull($this->usage());
    }

    public function test_staff_only_document_never_reaches_prompt(): void
    {
        $this->document('Topologi internal IP router 10.9.9.9 rahasia', 'staff', 'bast.pdf');
        $this->document('Panduan umum produk untuk customer', 'customer', 'panduan.pdf');
        $c = $this->conv();

        $this->svc->reply($c, 'Topologi internal IP router 10.9.9.9 rahasia');

        $prompt = $this->chat->calls[1]['messages'][1]['content'];
        $context = substr($prompt, 0, strpos($prompt, '</konteks>'));
        $this->assertStringNotContainsString('bast.pdf', $context);
        $this->assertStringNotContainsString('10.9.9.9', $context);
        $this->assertStringContainsString('Panduan umum produk untuk customer', $context);
    }

    public function test_secrets_redacted_before_ai_but_kept_in_conversation(): void
    {
        $c = $this->conv();

        $this->svc->reply($c, 'Login gagal, password=Rahasia#99 sudah benar');

        $this->assertStringNotContainsString('Rahasia#99', $this->promptText());
        $this->assertStringContainsString('[DISAMARKAN]', $this->promptText());
        $this->assertSame('Login gagal, password=Rahasia#99 sudah benar', $c->messages()->first()->content);
    }

    public function test_org_turned_off_throws_not_allowed(): void
    {
        $c = $this->conv();
        $this->org->forceFill(['ai_enabled' => false])->save();

        $this->expectException(AssistantNotAllowed::class);
        $this->svc->reply($c, 'Halo');
    }

    public function test_start_refuses_when_org_off(): void
    {
        $this->org->forceFill(['ai_enabled' => false])->save();

        $this->expectException(AssistantNotAllowed::class);
        $this->svc->start($this->customer);
    }

    public function test_ai_failure_keeps_user_message_and_throws_unavailable(): void
    {
        $c = $this->conv();
        $this->chat->fail = true;

        try {
            $this->svc->reply($c, 'Halo');
            $this->fail('AiUnavailable tidak dilempar');
        } catch (AiUnavailable) {
        }

        $this->assertSame(['user'], $c->messages()->pluck('role')->all());
    }

    public function test_busy_slots_throw_busy(): void
    {
        $c = $this->conv();
        $locks = [Cache::lock('ai-slot-0', 60), Cache::lock('ai-slot-1', 60)];
        foreach ($locks as $l) {
            $l->get();
        }

        try {
            $this->expectException(AiBusy::class);
            $this->svc->reply($c, 'Halo');
        } finally {
            foreach ($locks as $l) {
                $l->release();
            }
        }
    }

    public function test_feedback_and_resolve_never_override_ticket(): void
    {
        $c = $this->conv();
        $m = $this->svc->reply($c, 'Tanya');

        $this->svc->feedback($m, false);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
        $this->assertSame('belum', $m->fresh()->feedback);
        $this->svc->feedback($m, true);
        $this->assertSame('terjawab', $c->fresh()->outcome);

        $c->update(['outcome' => 'jadi_tiket']);
        $this->svc->feedback($m, false);
        $this->svc->resolve($c->fresh());
        $this->assertSame('jadi_tiket', $c->fresh()->outcome);
    }

    public function test_ticket_draft_from_ai_json_and_rejects_foreign_item(): void
    {
        $item = $this->org->inventoryItems()->first() ?? \App\Models\InventoryItem::where('organization_id', $this->org->id)->first();
        $c = $this->conv();
        $this->svc->reply($c, 'Database Oracle lambat sejak kemarin');
        $this->chat->calls = [];

        $this->aiReplies(json_encode(['subject' => 'Database lambat', 'description' => 'Sejak kemarin lambat.', 'inventory_item_id' => $item->id]));
        $draft = $this->svc->ticketDraft($c);
        $this->assertSame(['subject' => 'Database lambat', 'description' => 'Sejak kemarin lambat.', 'inventory_item_id' => $item->id], $draft);
        $this->assertArrayHasKey('json', $this->chat->calls[0]['opts']);
        $this->assertStringContainsString("{$item->id} - Oracle Prod", $this->promptText());

        $this->aiReplies(json_encode(['subject' => 'X', 'description' => 'Y', 'inventory_item_id' => 999999]));
        $this->assertNull($this->svc->ticketDraft($c)['inventory_item_id']);
    }

    public function test_ticket_draft_falls_back_when_ai_fails(): void
    {
        $c = $this->conv();
        $this->svc->reply($c, str_repeat('Database lambat ', 20));
        $this->svc->reply($c, 'Sudah restart');
        $this->chat->fail = true;

        $draft = $this->svc->ticketDraft($c);

        $this->assertSame(120, mb_strlen($draft['subject']));
        $this->assertStringContainsString("Sudah restart", $draft['description']);
        $this->assertNull($draft['inventory_item_id']);

        $this->chat->fail = false;
        $this->aiReplies('bukan json');
        $this->assertStringContainsString('Sudah restart', $this->svc->ticketDraft($c)['description']);
    }

    public function test_link_ticket_only_for_own_unlinked_conversation(): void
    {
        $c = $this->conv();
        $ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id]);
        $other = $this->userWithRole('custstaff', ['organization_id' => $this->org->id]);

        $this->assertFalse($this->svc->linkTicket($c->id, $other, $ticket));
        $this->assertTrue($this->svc->linkTicket($c->id, $this->customer, $ticket));
        $this->assertSame('jadi_tiket', $c->fresh()->outcome);
        $this->assertSame($ticket->id, $c->fresh()->ticket_id);

        $second = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id]);
        $this->assertFalse($this->svc->linkTicket($c->id, $this->customer, $second));
        $this->assertSame($ticket->id, $c->fresh()->ticket_id);
    }

    private function kbArticle(string $title, string $html, ?MasterProduct $product = null, string $status = 'published'): void
    {
        DB::table('kb_articles')->insert([
            'product_id' => ($product ?? $this->product)->id, 'title' => $title, 'slug' => Str::slug($title) . '-' . Str::random(5),
            'body_html' => $html, 'status' => $status, 'created_by' => $this->userWithRole('superadmin')->id,
            'published_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_pertanyaan_tanpa_sumber_relevan_otomatis_belum_terjawab(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Maaf, informasi tersebut belum tersedia. Silakan buat tiket.');

        $m = $this->svc->reply($c, 'Aplikasi gudang saya error saat cetak laporan');

        $this->assertTrue($m->unanswered);
        $this->assertSame([], $m->sources);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
    }

    public function test_sapaan_tanpa_sumber_tidak_dianggap_belum_terjawab(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Halo! Ada yang bisa saya bantu?');

        $m = $this->svc->reply($c, 'halo');

        $this->assertFalse($m->unanswered);
        $this->assertNull($c->fresh()->outcome);
    }

    public function test_pertanyaan_lanjutan_memakai_pertanyaan_sebelumnya_untuk_konteks(): void
    {
        $this->kbArticle('Backup Oracle gagal karena disk penuh', '<p>Bersihkan archive log lama lalu backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Bersihkan archive log lama.', 'lanjut', 'Lalu jalankan backup ulang.');

        $this->svc->reply($c, 'Backup Oracle gagal karena disk penuh');
        $m = $this->svc->reply($c, 'lalu langkah berikutnya bagaimana?');

        $this->assertFalse($m->unanswered);
        $this->assertSame('Backup Oracle gagal karena disk penuh', $m->sources[0]['title'] ?? null);
    }

    public function test_penolakan_penjawab_tanpa_sumber_jadi_belum_terjawab_bukan_ditolak(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', AssistantPrompts::BLOCKED_REPLY);

        $m = $this->svc->reply($c, 'replikasi standby gua macet gimana ?');

        $this->assertFalse($m->blocked);
        $this->assertTrue($m->unanswered);
        $this->assertStringNotContainsString('hanya dapat membantu', $m->content);
        $this->assertStringContainsString('buat tiket', $m->content);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
    }

    public function test_sapaan_setelah_pertanyaan_tidak_mewarisi_sumber(): void
    {
        $this->kbArticle('Reset password user database', '<p>Gunakan ALTER USER untuk reset password user database.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Gunakan ALTER USER.', 'lanjut', 'Halo! Ada yang bisa dibantu?');

        $this->svc->reply($c, 'Bagaimana reset password user database?');
        $m = $this->svc->reply($c, 'halo');

        $this->assertSame([], $m->sources);
        $this->assertFalse($m->unanswered);
    }

    public function test_tanpa_sumber_jawaban_ai_diganti_kalimat_baku(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Gunakan ALTER USER untuk mengganti password.');

        $m = $this->svc->reply($c, 'replikasi standby gua macet gimana ?');

        $this->assertTrue($m->unanswered);
        $this->assertStringNotContainsString('ALTER USER', $m->content);
        $this->assertStringContainsString('buat tiket', $m->content);
    }

    public function test_riwayat_penjawab_tanpa_pertanyaan_yang_ditolak(): void
    {
        $this->kbArticle('Koneksi database Oracle terputus setelah update', '<p>Cek listener dan firewall lalu restart service.</p>');
        $c = $this->conv();
        $this->aiReplies('luar_lingkup', 'lanjut', 'Cek listener dan firewall.');

        $this->svc->reply($c, 'cara membuat es cendol');
        $this->svc->reply($c, 'koneksi oracle nya terputus');

        $answer = $this->chat->calls[2]['messages'][1]['content'];
        $this->assertStringNotContainsString('es cendol', $answer);
        $this->assertStringNotContainsString(AssistantPrompts::BLOCKED_REPLY, $answer);
    }

    public function test_riwayat_penjawab_tanpa_giliran_belum_terjawab(): void
    {
        $this->kbArticle('Backup Oracle gagal karena disk penuh', '<p>Bersihkan archive log lama lalu backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'apa saja', 'lanjut', 'Bersihkan archive log lama.');

        $this->svc->reply($c, 'replikasi standby gua macet gimana ?');
        $m = $this->svc->reply($c, 'backup oracle gagal');

        $answer = $this->chat->calls[3]['messages'][1]['content'];
        $this->assertStringNotContainsString('replikasi standby', $answer);
        $this->assertStringNotContainsString('belum tersedia', $answer);
        $this->assertSame('Bersihkan archive log lama.', $m->content);
    }

    public function test_draf_tiket_tetap_memuat_pertanyaan_belum_terjawab(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', 'apa saja');
        $this->svc->reply($c, 'Aplikasi gudang error saat cetak laporan');
        $this->chat->calls = [];
        $this->aiReplies('{"subject":"Error cetak laporan","description":"x","inventory_item_id":null}');

        $this->svc->ticketDraft($c);

        $this->assertStringContainsString('Aplikasi gudang error saat cetak laporan', $this->promptText());
    }

    public function test_permintaan_lanjutan_mundur_ke_pertanyaan_yang_punya_sumber(): void
    {
        $this->kbArticle('Reason code U194 - Insufficient Liquidity to process payment', '<p>Lakukan top-up likuiditas.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Top-up likuiditas.', 'lanjut', 'Top-up liquidity.', 'lanjut', 'Top-up likuiditas.');

        $this->svc->reply($c, 'transaksi ditolak U194 harus ngapain');
        $this->svc->reply($c, 'in english');
        $m = $this->svc->reply($c, 'bahasa indo');

        $this->assertFalse($m->unanswered);
        $this->assertSame('Reason code U194 - Insufficient Liquidity to process payment', $m->sources[0]['title'] ?? null);
    }

    public function test_pertanyaan_berkode_tidak_meminjam_sumber_pertanyaan_lain(): void
    {
        $this->kbArticle('Reason code U312 - Request For Pay Not Found', '<p>Cek status RFP dengan PSR.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'PSR dipakai cek status.', 'lanjut', 'U555 belum ada.');

        $this->svc->reply($c, 'apa itu PSR');
        $m = $this->svc->reply($c, 'u555 itu knp');

        $this->assertSame([], $m->sources);
        $this->assertTrue($m->unanswered);
    }

    public function test_pembuka_basa_basi_dan_istilah_konteks_dibuang(): void
    {
        $this->document('Cek listener lalu restart service.', 'customer', 'panduan.pdf');
        $c = $this->conv();
        $this->aiReplies('lanjut', "Halo Bapak/Ibu, maaf menjawab pertanyaan seputar produk Viriya.\n\nBerdasarkan Konteks, cek listener lalu restart service.\n\nApakah ada pertanyaan lain seputar produk Viriya yang bisa saya bantu?");

        $m = $this->svc->reply($c, 'koneksi oracle terputus');

        $this->assertSame('Cek listener lalu restart service.', $m->content);
    }

    public function test_prompt_jawaban_mengatur_gaya_ringkas(): void
    {
        foreach (['Kalimat pertama langsung menjawab', 'Jangan menyebut "Konteks"', 'tabel Markdown', 'Jangan menambah tafsiran'] as $rule) {
            $this->assertStringContainsString($rule, AssistantPrompts::ANSWER);
        }
    }

    public function test_prompt_jawaban_tidak_menolak_bila_konteks_relevan(): void
    {
        // Terukur 27 Des 2026 lewat KLH: "Backup Oracle gagal, langkah pengecekannya apa?" dan
        // lanjutan "terus saya harus ngapain?" dijawab "belum tersedia" padahal artikelnya ada.
        foreach ([
            'walau kata-katanya berbeda dari pertanyaan',
            'Pertanyaan lanjutan',
            'hanya menjawab sebagian',
            'sama sekali tidak membahas',
            'jangan menyatakan daftar itu lengkap',
        ] as $rule) {
            $this->assertStringContainsString($rule, AssistantPrompts::ANSWER);
        }
        // Contoh kalimat penutup pernah tersalin mentah ke jawaban yang tidak soal koneksi.
        $this->assertStringNotContainsString('mengecek koneksinya', AssistantPrompts::ANSWER);
    }

    public function test_frasa_berdasarkan_dibuang_tanpa_menyatukan_pengantar_dengan_butir_daftar(): void
    {
        // Terlihat 27 Des 2026: "...berhubungan dengan alias - **U804**: ..." — butir pertama
        // menempel ke kalimat pengantar sehingga daftarnya rusak di layar.
        $this->assertSame(
            "Berikut daftar kode alias:\n- **U804**: A\n- **U805**: B",
            AssistantService::tidy("Berikut daftar kode alias berdasarkan data yang tersedia:\n- **U804**: A\n- **U805**: B"),
        );
        $this->assertSame(
            "Kode ini muncul saat alias tidak aktif.\n\n1. Cek status alias.",
            AssistantService::tidy("Berdasarkan informasi yang ada, kode ini muncul saat alias tidak aktif.\n\n1. Cek status alias."),
        );
        $this->assertSame(
            'Kode ini berarti alias tidak aktif.',
            AssistantService::tidy('Kode ini, berdasarkan data kami, berarti alias tidak aktif.'),
        );
    }

    public function test_sila_di_awal_ajakan_dijadikan_silakan(): void
    {
        // Terlihat di browser 27 Des 2026: "Sila sebutkan kode error…" (bukan bahasa Indonesia baku).
        $this->assertSame('Silakan sebutkan kode error yang muncul.', AssistantService::tidy('Sila sebutkan kode error yang muncul.'));
        $this->assertSame("1. Cek status.\n\nSilakan buat tiket.", AssistantService::tidy("1. Cek status.\n\nSila buat tiket."));
        $this->assertSame('Silakan buat tiket.', AssistantService::tidy('Silakan buat tiket.'));
        $this->assertSame('Sila pertama Pancasila.', AssistantService::tidy('Sila pertama Pancasila.'));
    }

    public function test_penutup_semoga_membantu_variasi_dibuang(): void
    {
        $this->assertSame('Isi jawaban.', AssistantService::tidy("Isi jawaban.\n\nSemoga informasi di atas membantu!"));
        $this->assertSame('Halo! Ada yang bisa dibantu?', AssistantService::tidy('Halo! Ada yang bisa dibantu?'));
    }

    public function test_prompt_memakai_nama_sala_dan_arahan_tiket(): void
    {
        $this->assertStringContainsString('Anda adalah Sala', AssistantPrompts::ANSWER);
        $this->assertStringContainsString('kapan perlu membuat tiket', AssistantPrompts::ANSWER);
        $this->assertStringStartsWith('Maaf, Sala hanya dapat membantu', AssistantPrompts::BLOCKED_REPLY);
    }

    /** Organisasi uji memiliki $own; BI-FAST (dan artikelnya) milik organisasi lain. */
    private function otherProduct(string $own = 'Oracle Database', string $name = 'BI-FAST Middleware (Iris Connect)'): MasterProduct
    {
        MasterProduct::query()->whereKeyNot($this->product->id)->update(['is_active' => false]);
        $this->product->update(['name' => $own]);
        $other = MasterProduct::factory()->create(['name' => $name]);
        $this->kbArticle('Reason code U258 - Timeout', '<p>Kode U258 berarti timeout di PSR.</p>', $other);

        return $other;
    }

    private function assertOtherProductRefusal(AssistantMessage $m, AssistantConversation $c, string $question): void
    {
        $this->assertSame(
            'Maaf, pertanyaan ini tentang produk yang tidak terdaftar untuk organisasi Anda, jadi Sala tidak dapat menjawabnya. '
            . 'Sala hanya membantu untuk produk Anda: **Oracle Database**. '
            . 'Bila menurut Anda ini keliru, silakan buat tiket agar tim Viriya memeriksanya.',
            $m->content, $question
        );
        $this->assertTrue($m->fresh()->other_product, $question);
        $this->assertFalse($m->fresh()->unanswered, $question);
        $this->assertSame([], $m->fresh()->sources, $question);
        $this->assertSame('produk_lain', $c->fresh()->outcome, $question);
        $this->assertTrue($c->fresh()->offerTicket(), $question);
        $this->assertCount(1, $this->chat->calls, "Hanya penyaring yang dipanggil: {$question}");
    }

    public function test_pertanyaan_seputar_kosalla_dijawab_dari_panduan_bukan_kalimat_belum_tersedia(): void
    {
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Klik **Buat tiket** di menu samping.');

        $m = app(AssistantService::class)->reply($c, 'Gimana cara buat tiket di Kosalla?');

        $this->assertSame('Klik **Buat tiket** di menu samping.', $m->content);
        $this->assertFalse($m->unanswered);
        $this->assertSame([['type' => 'panduan', 'title' => 'Panduan Kosalla', 'page' => null]], $m->sources);
        $this->assertStringContainsString('[Panduan Kosalla]', $this->chat->calls[1]['messages'][1]['content']);
        $this->assertNull($c->fresh()->outcome);
    }

    public function test_prompt_jawaban_tidak_memakai_penanda_bila_kode_yang_ditanya_ada_di_konteks(): void
    {
        // Terukur 28 Des 2026 lewat KLH: "U110" saja dijawab "belum tersedia" 7 dari 8 kali, dan
        // "What should I do when I get U111?" 6 dari 6 kali, padahal artikelnya ada di Konteks.
        foreach ([
            'Bila kode atau istilah yang ditanyakan tertulis di Konteks',
            'untuk pertanyaan dalam bahasa lain',
        ] as $rule) {
            $this->assertStringContainsString($rule, AssistantPrompts::ANSWER);
        }
        // Kode sungguhan sebagai contoh membuat model menolak kode itu; contohnya harus fiktif.
        $this->assertStringNotContainsString('"U110"', AssistantPrompts::ANSWER);
        // Terukur: tiap kalimat tambahan di bawah ini menaikkan penolakan "Backup Oracle saya gagal"
        // (2 dari 10 menjadi 5, 7, lalu 9 dari 10). Yang menutup sisanya adalah tanya ulang di kode.
        foreach (['Customer adalah pengguna produknya', '"what should I do"', 'jangan memakainya bila kode'] as $harmful) {
            $this->assertStringNotContainsString($harmful, AssistantPrompts::ANSWER);
        }
    }

    public function test_kode_di_judul_sumber_ditanya_ulang_sekali_bila_ai_menulis_belum_terjawab(): void
    {
        $this->kbArticle('Reason code U170 - Online Route Not Found', '<p>Kode U170: endpoint tujuan tidak ditemukan. Tindakan: periksa routing.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMohon maaf, informasi tersebut belum tersedia.", '**U170** berarti endpoint tujuan tidak ditemukan. Periksa routing.');

        $m = $this->svc->reply($c, 'How do I fix U170?');

        $this->assertSame('**U170** berarti endpoint tujuan tidak ditemukan. Periksa routing.', $m->content);
        $this->assertFalse($m->unanswered);
        $this->assertSame('Reason code U170 - Online Route Not Found', $m->sources[0]['title']);
        $this->assertNull($c->fresh()->outcome);
        $this->assertCount(3, $this->chat->calls);
        $retry = $this->chat->calls[2]['messages'][1]['content'];
        $this->assertStringContainsString('Catatan sistem: Konteks memuat artikel "Reason code U170 - Online Route Not Found" yang membahas hal yang ditanyakan.', $retry);
        $this->assertStringContainsString('Pertanyaan terakhir customer: How do I fix U170?', $retry);
    }

    public function test_semua_kata_penting_di_judul_sumber_ditanya_ulang_walau_tanpa_kode(): void
    {
        // Terukur 28 Des 2026: "Backup Oracle saya gagal" dijawab "belum tersedia" 2 sampai 9 dari 10 kali.
        $this->kbArticle('Backup Oracle gagal karena disk penuh', '<p>Bersihkan archive log lama lalu backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", 'Bersihkan archive log lama, lalu jalankan backup ulang.');

        $m = $this->svc->reply($c, 'Backup Oracle saya gagal');

        $this->assertSame('Bersihkan archive log lama, lalu jalankan backup ulang.', $m->content);
        $this->assertFalse($m->unanswered);
        $this->assertCount(3, $this->chat->calls);
        $this->assertStringContainsString('Konteks memuat artikel "Backup Oracle gagal karena disk penuh"', $this->chat->calls[2]['messages'][1]['content']);
    }

    public function test_pertanyaan_lanjutan_ditanya_ulang_berdasarkan_pertanyaan_yang_memberi_konteks(): void
    {
        $this->kbArticle('Reason code U170 - Online Route Not Found', '<p>Kode U170: endpoint tujuan tidak ditemukan. Tindakan: periksa routing.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', '**U170** berarti endpoint tujuan tidak ditemukan.');
        $this->svc->reply($c, 'Apa arti U170?');
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", 'Periksa routing.');

        $m = $this->svc->reply($c, 'terus saya harus ngapain?');

        $this->assertSame('Periksa routing.', $m->content);
        $this->assertFalse($m->unanswered);
        $this->assertStringContainsString('Konteks memuat artikel "Reason code U170 - Online Route Not Found"', end($this->chat->calls)['messages'][1]['content']);
    }

    public function test_tanya_ulang_yang_tetap_belum_terjawab_diterima_tanpa_panggilan_ketiga(): void
    {
        $this->kbArticle('Reason code U170 - Online Route Not Found', '<p>Kode U170: endpoint tujuan tidak ditemukan.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", 'tidak boleh terpakai');

        $m = $this->svc->reply($c, 'U170 itu biayanya berapa rupiah?');

        $this->assertTrue($m->unanswered);
        $this->assertSame('Maaf, belum tersedia.', $m->content);
        $this->assertSame([], $m->sources);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
        $this->assertCount(3, $this->chat->calls);
    }

    public function test_belum_terjawab_tanpa_kode_di_judul_sumber_tidak_ditanya_ulang(): void
    {
        $this->kbArticle('Backup Oracle gagal karena disk penuh', '<p>Bersihkan archive log lama lalu backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", 'tidak boleh terpakai');

        $m = $this->svc->reply($c, 'Backup Oracle gagal, lisensinya berapa harganya?');

        $this->assertTrue($m->unanswered);
        $this->assertCount(2, $this->chat->calls);
    }

    public function test_kode_yang_tidak_ada_di_judul_sumber_tidak_ditanya_ulang(): void
    {
        $this->kbArticle('Daftar reason code BI-FAST', '<p>U170 Online Route Not Found. U171 Timeout.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.", 'tidak boleh terpakai');

        $m = $this->svc->reply($c, 'U170 itu apa?');

        $this->assertTrue($m->unanswered);
        $this->assertCount(2, $this->chat->calls);
    }

    public function test_penyaring_diberi_nama_produk_sendiri_dan_produk_viriya_lain(): void
    {
        $this->otherProduct();
        MasterProduct::factory()->create(['name' => 'Produk Nonaktif', 'is_active' => false]);
        $this->aiReplies('luar_lingkup');

        $m = app(AssistantService::class)->reply($this->conv(), 'WiFi kantor lemot, gimana benerinnya?');

        $this->assertTrue($m->blocked);
        $guard = $this->chat->calls[0]['messages'][1]['content'];
        $this->assertStringContainsString('Produk organisasi customer: Oracle Database', $guard);
        $this->assertStringContainsString('Produk Viriya lain: BI-FAST Middleware (Iris Connect)', $guard);
        $this->assertStringNotContainsString('Produk Nonaktif', $guard);
    }

    public function test_kode_milik_produk_lain_ditolak_tegas_tanpa_memanggil_penjawab(): void
    {
        $this->otherProduct();
        $c = $this->conv();
        $this->aiReplies('lanjut', 'JANGAN DIPAKAI');

        $m = $this->svc->reply($c, 'Apa arti reason code U258?');

        $this->assertOtherProductRefusal($m, $c, 'U258');
        $this->assertStringNotContainsStringIgnoringCase('fast', $m->content);
        $this->assertSame(1, $this->usage()->count);
        $this->assertSame(0, $this->usage()->unanswered);
    }

    public function test_nama_produk_lain_dalam_berbagai_tulisan_ditolak_tegas(): void
    {
        $this->otherProduct();
        foreach (['Apa itu PSR di BI-FAST?', 'bifast error', 'Bi Fast', 'Iris tidak jalan'] as $question) {
            $c = $this->conv();
            $this->chat->calls = [];
            $this->aiReplies('lanjut', 'JANGAN DIPAKAI');

            $this->assertOtherProductRefusal($this->svc->reply($c, $question), $c, $question);
        }
    }

    public function test_pemilik_produk_dijawab_seperti_biasa(): void
    {
        $other = $this->otherProduct();
        InventoryItem::factory()->create(['organization_id' => $this->org->id, 'master_product_id' => $other->id]);
        $c = $this->conv();
        $this->aiReplies('lanjut', 'U258 berarti timeout.');

        $m = $this->svc->reply($c, 'Apa arti reason code U258 di BI-FAST?');

        $this->assertSame('U258 berarti timeout.', $m->content);
        $this->assertFalse($m->other_product);
        $this->assertSame('Reason code U258 - Timeout', $m->sources[0]['title']);
        $this->assertNull($c->fresh()->outcome);
    }

    public function test_tanpa_sinyal_produk_lain_tetap_alur_lama(): void
    {
        $other = $this->otherProduct();
        $this->kbArticle('Backup gagal karena disk penuh', '<p>Backup saya gagal karena disk penuh.</p>', $other);
        $this->kbArticle('Reason code U777', '<p>Draf U777.</p>', $other, 'draft');
        $questions = [
            'kode di KB mana pun tidak ada' => 'Apa arti reason code U555?',
            'artikel berkode belum terbit' => 'Apa arti reason code U777?',
            'mirip artikel produk lain' => 'backup saya gagal karena disk penuh',
            'produk sendiri + produk lain' => 'cara migrasi dari BI-FAST ke Oracle',
            'kata generik' => 'middleware database server connect error',
            'potongan kata' => 'proses irisan gambar breakfast rusak',
        ];
        foreach ($questions as $label => $question) {
            $c = $this->conv();
            $this->chat->calls = [];
            $this->aiReplies('lanjut', 'apa saja');

            $m = $this->svc->reply($c, $question);

            $this->assertCount(2, $this->chat->calls, $label);
            $this->assertTrue($m->unanswered, $label);
            $this->assertFalse($m->other_product, $label);
            $this->assertSame('belum_terjawab', $c->fresh()->outcome, $label);
        }
    }

    public function test_nama_produk_lain_ditolak_walau_artikel_produk_sendiri_kebetulan_mirip(): void
    {
        $this->otherProduct();
        $this->kbArticle('Backup gagal karena disk penuh', '<p>Bersihkan archive log lalu jalankan backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'JANGAN DIPAKAI');

        // Tanpa pemeriksaan ini Sala menjawab soal BI-FAST dengan isi artikel Oracle.
        $question = 'backup BI-FAST gagal karena disk penuh';
        $this->assertOtherProductRefusal($this->svc->reply($c, $question), $c, $question);
    }

    public function test_nama_produk_lain_tidak_ditolak_bila_artikel_produk_sendiri_memang_membahasnya(): void
    {
        $this->otherProduct('Tibero', 'Oracle Database');
        $this->kbArticle('Migrasi data dari Oracle', '<p>Langkah migrasi data dari Oracle: ekspor skema, lalu impor.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'Ekspor skema, lalu impor.');

        $m = $this->svc->reply($c, 'bagaimana langkah migrasi data dari Oracle?');

        $this->assertSame('Ekspor skema, lalu impor.', $m->content);
        $this->assertFalse($m->other_product);
        $this->assertSame('Migrasi data dari Oracle', $m->sources[0]['title']);
    }

    public function test_kode_produk_lain_tidak_ditolak_bila_customer_menyebut_produknya_sendiri(): void
    {
        $this->otherProduct();
        $c = $this->conv();
        $this->aiReplies('lanjut', 'apa saja');

        $m = $this->svc->reply($c, 'Oracle saya error U258, kenapa?');

        $this->assertFalse($m->other_product);
        $this->assertTrue($m->unanswered);
        $this->assertSame('belum_terjawab', $c->fresh()->outcome);
    }

    public function test_kode_yang_hanya_ada_di_isi_artikel_produk_lain_bukan_sinyal(): void
    {
        $other = $this->otherProduct();
        // "v19" / "x86" adalah istilah biasa yang berbentuk seperti kode; hanya judul artikel
        // (mis. "Reason code U258 - …") yang menunjukkan kode itu memang milik produk tersebut.
        $this->kbArticle('Catatan instalasi', '<p>Didukung di v19 dan arsitektur x86.</p>', $other);
        foreach (['upgrade ke v19 gagal terus', 'server x86 saya lambat sekali'] as $question) {
            $c = $this->conv();
            $this->chat->calls = [];
            $this->aiReplies('lanjut', 'apa saja');

            $m = $this->svc->reply($c, $question);

            $this->assertFalse($m->other_product, $question);
            $this->assertTrue($m->unanswered, $question);
        }
    }

    public function test_produk_nonaktif_dan_kata_bersama_bukan_sinyal(): void
    {
        $this->otherProduct()->update(['is_active' => false]);
        MasterProduct::factory()->create(['name' => 'Oracle GoldenGate']);
        foreach (['bifast error terus', 'oracle error terus'] as $question) {
            $c = $this->conv();
            $this->aiReplies('lanjut', 'apa saja');

            $this->assertTrue($this->svc->reply($c, $question)->unanswered, $question);
        }
    }

    public function test_penolakan_produk_lain_tidak_menimpa_jadi_tiket(): void
    {
        $this->otherProduct();
        $c = $this->conv();
        $c->update(['outcome' => 'jadi_tiket']);
        $this->aiReplies('lanjut');

        $this->assertTrue($this->svc->reply($c, 'bifast error')->other_product);
        $this->assertSame('jadi_tiket', $c->fresh()->outcome);
    }

    public function test_riwayat_penjawab_tanpa_giliran_produk_lain(): void
    {
        $this->otherProduct();
        $this->kbArticle('Backup Oracle gagal karena disk penuh', '<p>Bersihkan archive log lama lalu backup ulang.</p>');
        $c = $this->conv();
        $this->aiReplies('lanjut', 'lanjut', 'Bersihkan archive log lama.');

        $this->svc->reply($c, 'bifast error');
        $m = $this->svc->reply($c, 'backup oracle gagal');

        $this->assertSame('Bersihkan archive log lama.', $m->content);
        $this->assertFalse($c->fresh()->offerTicket());
        foreach ([1, 2] as $call) {
            $prompt = $this->chat->calls[$call]['messages'][1]['content'];
            $this->assertStringNotContainsString('bifast', $prompt);
            $this->assertStringNotContainsString('tidak terdaftar', $prompt);
        }
    }

    public function test_organisasi_tanpa_produk_ditolak_tanpa_daftar_produk(): void
    {
        $this->otherProduct();
        InventoryItem::where('organization_id', $this->org->id)->delete();
        $c = $this->conv();
        $this->aiReplies('lanjut');

        $m = $this->svc->reply($c, 'Apa arti reason code U258?');

        $this->assertSame(
            'Maaf, pertanyaan ini tentang produk yang tidak terdaftar untuk organisasi Anda, jadi Sala tidak dapat menjawabnya. '
            . 'Bila menurut Anda ini keliru, silakan buat tiket agar tim Viriya memeriksanya.',
            $m->content
        );
        $this->assertSame('produk_lain', $c->fresh()->outcome);
    }

    public function test_beberapa_produk_milik_organisasi_dipisah_koma(): void
    {
        $this->otherProduct();
        $second = MasterProduct::factory()->create(['name' => 'Tibero']);
        InventoryItem::factory()->create(['organization_id' => $this->org->id, 'master_product_id' => $second->id]);
        $c = $this->conv();
        $this->aiReplies('lanjut');

        $this->assertStringContainsString('produk Anda: **Oracle Database**, **Tibero**. Bila', $this->svc->reply($c, 'bifast error')->content);
    }

    public function test_umpan_balik_untuk_penolakan_produk_lain_ditolak(): void
    {
        $this->otherProduct();
        $c = $this->conv();
        $this->aiReplies('lanjut');
        $m = $this->svc->reply($c, 'bifast error');

        $this->expectException(\InvalidArgumentException::class);
        $this->svc->feedback($m, true);
    }
}
