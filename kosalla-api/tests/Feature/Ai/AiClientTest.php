<?php

namespace Tests\Feature\Ai;

use App\Models\AiDocument;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\ChatClient;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\Contracts\EmbedClient;
use App\Services\Ai\DocumentTooLong;
use App\Services\Ai\Fake\FakeChatClient;
use App\Services\Ai\Http\HttpChatClient;
use App\Services\Ai\Http\HttpDocumentReader;
use App\Services\Ai\Http\HttpEmbedClient;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** G4 tahap 1 Task 1: klien server AI (vLLM OpenAI-compatible + docling) dan versi palsunya. */
class AiClientTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'ai.base_url' => 'http://ai.test/v1',
            'ai.api_key' => 'k',
            'ai.chat_model' => 'm',
            'ai.embed_base_url' => 'http://embed.test/v1',
            'ai.embed_model' => 'e',
            'ai.docling_url' => 'http://docling.test',
            'ai.docling_poll_seconds' => 0,
            'ai.timeout' => 5,
        ]);
    }

    public function test_http_chat_posts_openai_request_and_returns_content(): void
    {
        Http::fake(['ai.test/*' => Http::response(['choices' => [['message' => ['content' => 'Halo']]]])]);

        $out = app(HttpChatClient::class)->complete([['role' => 'user', 'content' => 'hai']]);

        $this->assertSame('Halo', $out);
        Http::assertSent(fn (Request $r) => $r->url() === 'http://ai.test/v1/chat/completions'
            && $r->hasHeader('Authorization', 'Bearer k')
            && $r['model'] === 'm'
            && $r['messages'][0]['content'] === 'hai'
            && $r['temperature'] == 0.3
            && $r['max_tokens'] === 1536
            && $r['chat_template_kwargs']['enable_thinking'] === false);
    }

    public function test_http_chat_sends_structured_choice_when_choice_given(): void
    {
        Http::fake(['ai.test/*' => Http::response(['choices' => [['message' => ['content' => 'lanjut']]]])]);

        app(HttpChatClient::class)->complete([['role' => 'user', 'content' => 'x']], ['choice' => ['lanjut', 'luar_lingkup']]);

        Http::assertSent(fn (Request $r) => $r['structured_outputs']['choice'] === ['lanjut', 'luar_lingkup']
            && $r['temperature'] == 0
            && $r['max_tokens'] === 16
            && !isset($r['guided_choice']));
    }

    public function test_http_chat_throws_unavailable_on_500(): void
    {
        Http::fake(['ai.test/*' => Http::response([], 500)]);
        $this->expectException(AiUnavailable::class);
        app(HttpChatClient::class)->complete([['role' => 'user', 'content' => 'x']]);
    }

    public function test_http_chat_throws_unavailable_on_empty_choices(): void
    {
        Http::fake(['ai.test/*' => Http::response(['choices' => []])]);
        $this->expectException(AiUnavailable::class);
        app(HttpChatClient::class)->complete([['role' => 'user', 'content' => 'x']]);
    }

    public function test_http_chat_throws_unavailable_on_connection_error(): void
    {
        Http::fake(fn () => throw new ConnectionException('mati'));
        $this->expectException(AiUnavailable::class);
        app(HttpChatClient::class)->complete([['role' => 'user', 'content' => 'x']]);
    }

    public function test_http_ping_true_on_models_ok_false_on_error(): void
    {
        Http::fake(['ai.test/v1/models' => Http::response(['data' => []])]);
        $this->assertTrue(app(HttpChatClient::class)->ping());

        Http::fake(fn () => throw new ConnectionException('mati'));
        $this->assertFalse(app(HttpChatClient::class)->ping());
    }

    public function test_http_embed_returns_vectors_in_input_order(): void
    {
        Http::fake(['embed.test/*' => Http::response(['data' => [
            ['index' => 1, 'embedding' => [0.2, 0.2]],
            ['index' => 0, 'embedding' => [0.1, 0.1]],
        ]])]);

        $out = app(HttpEmbedClient::class)->embed(['a', 'b']);

        $this->assertSame([[0.1, 0.1], [0.2, 0.2]], $out);
        Http::assertSent(fn (Request $r) => $r->url() === 'http://embed.test/v1/embeddings'
            && $r['model'] === 'e' && $r['input'] === ['a', 'b']);
    }

    /**
     * docling-serve palsu dengan alur kirim -> status -> hasil. Tiap isi di $documents
     * adalah hasil satu kali baca (baca kedua = baca ulang dengan OCR paksa).
     *
     * @param list<string> $documents
     * @param list<string> $statuses status yang dijawab berturut-turut saat ditanya
     */
    private function fakeDocling(array $documents, array $statuses = ['success']): void
    {
        $submit = Http::sequence();
        $result = Http::sequence();
        foreach ($documents as $i => $md) {
            $submit->push(['task_id' => 'tugas-' . ($i + 1)]);
            $result->push(['document' => ['md_content' => $md], 'status' => 'success']);
        }
        $status = Http::sequence();
        foreach ($statuses as $st) {
            $status->push(['task_status' => $st]);
        }
        $status->whenEmpty(Http::response(['task_status' => 'success']));

        Http::fake([
            'docling.test/v1/convert/file/async' => $submit,
            'docling.test/v1/status/poll/*' => $status,
            'docling.test/v1/result/*' => $result,
        ]);
    }

    /** Isi permintaan "kirim dokumen" yang tercatat, berurutan. @return list<string> */
    private function submissions(): array
    {
        return Http::recorded(fn (Request $r) => str_ends_with($r->url(), '/v1/convert/file/async'))
            ->map(fn ($pair) => $pair[0]->body())->values()->all();
    }

    public function test_http_docling_returns_pages(): void
    {
        $this->fakeDocling(["Bab 1\n\n<!-- halaman -->\n\nBab 2\n<!-- halaman -->\n   \n<!-- halaman -->Bab 4"]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $pages = app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        $this->assertSame([
            ['page' => 1, 'text' => 'Bab 1'],
            ['page' => 2, 'text' => 'Bab 2'],
            ['page' => 4, 'text' => 'Bab 4'],
        ], $pages);
        Http::assertSent(fn (Request $r) => $r->url() === 'http://docling.test/v1/convert/file/async');
        Http::assertSent(fn (Request $r) => $r->url() === 'http://docling.test/v1/result/tugas-1');
        // Endpoint sinkron diputus docling setelah 120 detik (HTTP 504), jadi tidak boleh dipakai.
        Http::assertNotSent(fn (Request $r) => $r->url() === 'http://docling.test/v1/convert/file');
        @unlink($path);
    }

    public function test_http_docling_mengirim_isi_dan_nama_file(): void
    {
        $this->fakeDocling(['Isi']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4 ISI-FILE-UJI');

        app(HttpDocumentReader::class)->read($path, 'manual besar.pdf');

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/v1/convert/file/async')
            && str_contains($r->body(), '%PDF-1.4 ISI-FILE-UJI')
            && str_contains($r->body(), 'filename="manual besar.pdf"')
            && str_contains($r->body(), 'name="do_ocr"'));
        @unlink($path);
    }

    /** Nilai satu isian formulir multipart (di antaranya ada baris header seperti Content-Length). */
    private static function partValue(string $body, string $name): ?string
    {
        return preg_match('/name="' . preg_quote($name, '/') . '"\r\n(?:[^\r\n]+\r\n)*\r\n([^\r\n]*)\r\n--/', $body, $m) ? $m[1] : null;
    }

    public function test_http_docling_meminta_gambar_sebagai_penanda_bukan_data_gambar(): void
    {
        $this->fakeDocling(['Isi dokumen yang terbaca dengan baik.']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        // Tanpa ini docling menaruh gambar sebagai base64 di Markdown dan ikut terpotong sebagai "teks".
        Http::assertSent(fn (Request $r) => self::partValue($r->body(), 'image_export_mode') === 'placeholder');
        @unlink($path);
    }

    public function test_http_docling_teks_terbaca_hanya_dibaca_sekali_tanpa_ocr_paksa(): void
    {
        $this->fakeDocling(['Transaksi ditolak karena rekening penerima tidak aktif.<!-- halaman -->| 2026 | 1.250,50 | 35% |']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        $this->assertCount(1, $this->submissions());
        $this->assertStringNotContainsString('name="force_ocr"', $this->submissions()[0]);
        @unlink($path);
    }

    public function test_http_docling_teks_rusak_dibaca_ulang_dengan_ocr_paksa(): void
    {
        $rusak = '%( 2 %(%3. /(((1&/& $#!@ ^&*( )(*& %$#@ !@#$ ^&*() _+{} :"<>?';
        $this->fakeDocling(["Kop surat yang terbaca dengan baik.<!-- halaman -->{$rusak}", 'Kop surat yang terbaca dengan baik.<!-- halaman -->Isi surat hasil baca ulang.']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4 ISI-FILE-UJI');

        $pages = app(HttpDocumentReader::class)->read($path, 'surat.pdf');

        $this->assertSame([
            ['page' => 1, 'text' => 'Kop surat yang terbaca dengan baik.'],
            ['page' => 2, 'text' => 'Isi surat hasil baca ulang.'],
        ], $pages);
        $bodies = $this->submissions();
        $this->assertCount(2, $bodies);
        $this->assertStringNotContainsString('name="force_ocr"', $bodies[0]);
        $this->assertSame('true', self::partValue($bodies[1], 'force_ocr'));
        $this->assertStringContainsString('%PDF-1.4 ISI-FILE-UJI', $bodies[1], 'baca ulang harus mengirim file yang sama');
        @unlink($path);
    }

    public function test_http_docling_mengirim_kunci_api_di_header_x_api_key(): void
    {
        config(['ai.docling_api_key' => 'kunci-docling-uji']);
        $this->fakeDocling(['Isi dokumen yang terbaca.']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        // docling-serve menolak (401) tanpa header ini; kunci server AI (Authorization) tidak berlaku di sana.
        $this->assertCount(3, Http::recorded(), 'kirim, status, hasil');
        foreach (Http::recorded() as [$r]) {
            $this->assertSame(['kunci-docling-uji'], $r->header('X-Api-Key'), $r->url());
            $this->assertFalse($r->hasHeader('Authorization'));
        }
        @unlink($path);
    }

    public function test_http_docling_tanpa_kunci_tidak_mengirim_header_kosong(): void
    {
        config(['ai.docling_api_key' => '']);
        $this->fakeDocling(['Isi dokumen yang terbaca.']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        foreach (Http::recorded() as [$r]) {
            $this->assertFalse($r->hasHeader('X-Api-Key'), $r->url());
        }
        @unlink($path);
    }

    public function test_http_docling_ocr_paksa_hanya_mengganti_halaman_yang_rusak(): void
    {
        // Terukur pada dokumen BI-FAST: OCR paksa mengubah ±8% kata di halaman yang teksnya
        // sudah benar (RelatedEndToEndId -> RelatedEndToEndld). Halaman bagus harus tetap asli.
        $rusak = '| • • • • | • • • • |' . "\n" . '| ◦ ◦ ◦ | ◦ ◦ ◦ |';
        $this->fakeDocling([
            "Nama kolom RelatedEndToEndId wajib diisi.<!-- halaman -->{$rusak}<!-- halaman -->Penutup bab ini.",
            'Nama kolom RelatedEndToEndld wajib diisi.<!-- halaman -->| Kode | Arti |<!-- halaman -->Penutup bab ini',
        ]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $pages = app(HttpDocumentReader::class)->read($path, 'panduan.pdf');

        $this->assertSame([
            ['page' => 1, 'text' => 'Nama kolom RelatedEndToEndId wajib diisi.'],
            ['page' => 2, 'text' => '| Kode | Arti |'],
            ['page' => 3, 'text' => 'Penutup bab ini.'],
        ], $pages);
        @unlink($path);
    }

    public function test_http_docling_halaman_rusak_dibuang_bila_ocr_paksa_tidak_membacanya(): void
    {
        $rusak = '| • • • • | • • • • |' . "\n" . '| ◦ ◦ ◦ | ◦ ◦ ◦ |';
        $this->fakeDocling([
            "Halaman pertama yang terbaca.<!-- halaman -->{$rusak}<!-- halaman -->{$rusak}",
            "Halaman pertama yang terbaca.<!-- halaman -->   <!-- halaman -->{$rusak}",
        ]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $pages = app(HttpDocumentReader::class)->read($path, 'panduan.pdf');

        // Simbol tanpa arti tidak boleh ikut dipotong dan di-embed.
        $this->assertSame([['page' => 1, 'text' => 'Halaman pertama yang terbaca.']], $pages);
        @unlink($path);
    }

    public function test_http_docling_dibatasi_sampai_satu_halaman_di_atas_batas(): void
    {
        $this->fakeDocling(['Isi dokumen yang terbaca.']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        // Rentang 1..501: docling berhenti membaca di halaman 501 (cukup untuk tahu dokumen terlalu panjang).
        preg_match_all('/name="page_range"\r\n(?:[^\r\n]+\r\n)*\r\n(\d+)\r\n--/', $this->submissions()[0], $m);
        $this->assertSame(['1', (string) (AiDocument::MAX_PAGES + 1)], $m[1]);
        @unlink($path);
    }

    public function test_http_docling_dokumen_di_atas_batas_halaman_melempar_document_too_long(): void
    {
        // Halaman ke-501 kosong: tetap terhitung, supaya dokumen tidak diterima terpotong diam-diam.
        $this->fakeDocling([str_repeat('Isi halaman.<!-- halaman -->', AiDocument::MAX_PAGES) . '   ']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $this->expectException(DocumentTooLong::class);
        try {
            app(HttpDocumentReader::class)->read($path, 'manual.pdf');
        } finally {
            @unlink($path);
        }
    }

    public function test_http_docling_tepat_di_batas_halaman_diterima(): void
    {
        $this->fakeDocling([implode('<!-- halaman -->', array_fill(0, AiDocument::MAX_PAGES, 'Isi halaman.'))]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $this->assertCount(AiDocument::MAX_PAGES, app(HttpDocumentReader::class)->read($path, 'manual.pdf'));
        @unlink($path);
    }

    public function test_http_docling_menunggu_sampai_tugas_selesai(): void
    {
        $this->fakeDocling(['Isi dokumen yang terbaca.'], ['pending', 'started', 'success']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $pages = app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        $this->assertSame([['page' => 1, 'text' => 'Isi dokumen yang terbaca.']], $pages);
        $this->assertCount(3, Http::recorded(fn (Request $r) => str_contains($r->url(), '/v1/status/poll/tugas-1')));
        @unlink($path);
    }

    public function test_http_docling_tugas_gagal_melempar_unavailable_tanpa_mengambil_hasil(): void
    {
        $this->fakeDocling(['tidak dipakai'], ['started', 'failure']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        try {
            app(HttpDocumentReader::class)->read($path, 'manual.pdf');
            $this->fail('Seharusnya melempar AiUnavailable.');
        } catch (AiUnavailable $e) {
            $this->assertStringContainsString('gagal', $e->getMessage());
        }
        Http::assertNotSent(fn (Request $r) => str_contains($r->url(), '/v1/result/'));
        @unlink($path);
    }

    public function test_http_docling_berhenti_menunggu_setelah_batas_waktu(): void
    {
        config(['ai.docling_timeout' => 0]);
        $this->fakeDocling(['tidak dipakai'], ['started', 'started', 'started']);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        try {
            app(HttpDocumentReader::class)->read($path, 'manual.pdf');
            $this->fail('Seharusnya melempar AiUnavailable.');
        } catch (AiUnavailable $e) {
            $this->assertStringContainsString('tidak selesai', $e->getMessage());
        }
        Http::assertNotSent(fn (Request $r) => str_contains($r->url(), '/v1/result/'));
        @unlink($path);
    }

    public function test_http_docling_file_hilang_melempar_unavailable(): void
    {
        $this->fakeDocling(['Isi']);

        try {
            app(HttpDocumentReader::class)->read(sys_get_temp_dir() . '/tidak-ada-' . uniqid() . '.pdf', 'x.pdf');
            $this->fail('Seharusnya melempar AiUnavailable.');
        } catch (AiUnavailable $e) {
            $this->assertStringContainsString('tidak bisa dibuka', $e->getMessage());
        }
        Http::assertNothingSent();
    }

    public function test_http_docling_throws_unavailable_on_error(): void
    {
        Http::fake(['docling.test/*' => Http::response([], 503)]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        $this->expectException(AiUnavailable::class);
        app(HttpDocumentReader::class)->read($path, 'manual.pdf');
    }

    public function test_container_resolves_fake_when_driver_fake_and_http_when_http(): void
    {
        config(['ai.driver' => 'fake']);
        $this->refreshAiBindings();
        $this->assertInstanceOf(FakeChatClient::class, app(ChatClient::class));

        config(['ai.driver' => 'http']);
        $this->refreshAiBindings();
        $this->assertInstanceOf(HttpChatClient::class, app(ChatClient::class));
        $this->assertInstanceOf(HttpEmbedClient::class, app(EmbedClient::class));
        $this->assertInstanceOf(HttpDocumentReader::class, app(DocumentReader::class));
    }

    public function test_fake_chat_returns_queued_replies_records_calls_and_can_fail(): void
    {
        $fake = new FakeChatClient();
        $fake->replies = ['satu'];
        $this->assertSame('satu', $fake->complete([['role' => 'user', 'content' => 'q']]));
        $this->assertSame('Jawaban contoh dari AI palsu.', $fake->complete([['role' => 'user', 'content' => 'q2']]));
        $this->assertCount(2, $fake->calls);

        $fake->fail = true;
        $this->expectException(AiUnavailable::class);
        $fake->complete([['role' => 'user', 'content' => 'q3']]);
    }

    private function refreshAiBindings(): void
    {
        foreach ([ChatClient::class, EmbedClient::class, DocumentReader::class] as $abstract) {
            app()->forgetInstance($abstract);
        }
    }

    public function test_fake_client_answers_json_from_schema(): void
    {
        $fake = new FakeChatClient();

        $reply = $fake->complete([['role' => 'user', 'content' => 'x']], ['json' => [
            'type' => 'object',
            'properties' => ['masalah' => ['type' => 'string'], 'inventory_item_id' => ['type' => ['integer', 'null']]],
        ]]);

        $this->assertSame(['masalah' => 'Contoh masalah dari AI palsu.', 'inventory_item_id' => null], json_decode($reply, true));
    }

    public function test_fake_client_answers_nested_json(): void
    {
        $reply = (new FakeChatClient())->complete([['role' => 'user', 'content' => 'x']], ['json' => [
            'type' => 'object',
            'properties' => ['topics' => ['type' => 'array', 'items' => [
                'type' => 'object',
                'properties' => ['label' => ['type' => 'string'], 'nomor' => ['type' => 'array', 'items' => ['type' => 'integer']]],
            ]]],
        ]]);

        $this->assertSame(['topics' => [['label' => 'Contoh label dari AI palsu.', 'nomor' => [1]]]], json_decode($reply, true));
    }
}
