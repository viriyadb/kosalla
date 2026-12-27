<?php

namespace Tests\Feature\Ai;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\ChatClient;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\Contracts\EmbedClient;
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

    public function test_http_docling_returns_pages(): void
    {
        Http::fake(['docling.test/*' => Http::response(['document' => [
            'md_content' => "Bab 1\n\n<!-- halaman -->\n\nBab 2\n<!-- halaman -->\n   \n<!-- halaman -->Bab 4",
        ]])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        $pages = app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        $this->assertSame([
            ['page' => 1, 'text' => 'Bab 1'],
            ['page' => 2, 'text' => 'Bab 2'],
            ['page' => 4, 'text' => 'Bab 4'],
        ], $pages);
        Http::assertSent(fn (Request $r) => $r->url() === 'http://docling.test/v1/convert/file');
        @unlink($path);
    }

    public function test_http_docling_mengirim_isi_dan_nama_file(): void
    {
        Http::fake(['docling.test/*' => Http::response(['document' => ['md_content' => 'Isi']])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4 ISI-FILE-UJI');

        app(HttpDocumentReader::class)->read($path, 'manual besar.pdf');

        Http::assertSent(fn (Request $r) => str_contains($r->body(), '%PDF-1.4 ISI-FILE-UJI')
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
        Http::fake(['docling.test/*' => Http::response(['document' => ['md_content' => 'Isi dokumen yang terbaca dengan baik.']])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        // Tanpa ini docling menaruh gambar sebagai base64 di Markdown dan ikut terpotong sebagai "teks".
        Http::assertSent(fn (Request $r) => self::partValue($r->body(), 'image_export_mode') === 'placeholder');
        @unlink($path);
    }

    public function test_http_docling_teks_terbaca_hanya_dibaca_sekali_tanpa_ocr_paksa(): void
    {
        Http::fake(['docling.test/*' => Http::response(['document' => [
            'md_content' => 'Transaksi ditolak karena rekening penerima tidak aktif.<!-- halaman -->| 2026 | 1.250,50 | 35% |',
        ]])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $r) => !str_contains($r->body(), 'name="force_ocr"'));
        @unlink($path);
    }

    public function test_http_docling_teks_rusak_dibaca_ulang_dengan_ocr_paksa(): void
    {
        $rusak = '%( 2 %(%3. /(((1&/& $#!@ ^&*( )(*& %$#@ !@#$ ^&*() _+{} :"<>?';
        Http::fake(['docling.test/*' => Http::sequence()
            ->push(['document' => ['md_content' => "Kop surat yang terbaca dengan baik.<!-- halaman -->{$rusak}"]])
            ->push(['document' => ['md_content' => 'Kop surat yang terbaca dengan baik.<!-- halaman -->Isi surat hasil baca ulang.']]),
        ]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4 ISI-FILE-UJI');

        $pages = app(HttpDocumentReader::class)->read($path, 'surat.pdf');

        $this->assertSame([
            ['page' => 1, 'text' => 'Kop surat yang terbaca dengan baik.'],
            ['page' => 2, 'text' => 'Isi surat hasil baca ulang.'],
        ], $pages);
        Http::assertSentCount(2);
        $bodies = Http::recorded()->map(fn ($pair) => $pair[0]->body())->all();
        $this->assertStringNotContainsString('name="force_ocr"', $bodies[0]);
        $this->assertSame('true', self::partValue($bodies[1], 'force_ocr'));
        $this->assertStringContainsString('%PDF-1.4 ISI-FILE-UJI', $bodies[1], 'baca ulang harus mengirim file yang sama');
        @unlink($path);
    }

    public function test_http_docling_mengirim_kunci_api_di_header_x_api_key(): void
    {
        config(['ai.docling_api_key' => 'kunci-docling-uji']);
        Http::fake(['docling.test/*' => Http::response(['document' => ['md_content' => 'Isi dokumen yang terbaca.']])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        // docling-serve menolak (401) tanpa header ini; kunci server AI (Authorization) tidak berlaku di sana.
        Http::assertSent(fn (Request $r) => $r->header('X-Api-Key') === ['kunci-docling-uji'] && !$r->hasHeader('Authorization'));
        @unlink($path);
    }

    public function test_http_docling_tanpa_kunci_tidak_mengirim_header_kosong(): void
    {
        config(['ai.docling_api_key' => '']);
        Http::fake(['docling.test/*' => Http::response(['document' => ['md_content' => 'Isi dokumen yang terbaca.']])]);
        $path = tempnam(sys_get_temp_dir(), 'doc');
        file_put_contents($path, '%PDF-1.4');

        app(HttpDocumentReader::class)->read($path, 'manual.pdf');

        Http::assertSent(fn (Request $r) => !$r->hasHeader('X-Api-Key'));
        @unlink($path);
    }

    public function test_http_docling_file_hilang_melempar_unavailable(): void
    {
        Http::fake(['docling.test/*' => Http::response(['document' => ['md_content' => 'Isi']])]);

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
