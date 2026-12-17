<?php

namespace Tests\Feature\Ai;

use App\Services\Ai\AiDocumentSearch;
use App\Services\Ai\Contracts\ChatClient;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\Contracts\EmbedClient;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\Http\HttpDocumentReader;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * AI_PROVIDER=nvidia (uji lokal dengan API NVIDIA / build.nvidia.com, OpenAI-compatible):
 * tanpa parameter khusus vLLM, batasan jawaban lewat instruksi + perapian hasil,
 * embedding dengan `input_type`. Default `vllm` tetap seperti semula.
 */
class AiProviderNvidiaTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'ai.driver' => 'http',
            'ai.provider' => 'nvidia',
            'ai.base_url' => 'https://nv.test/v1',
            'ai.embed_base_url' => 'https://nv.test/v1',
            'ai.api_key' => 'kunci-uji',
            'ai.chat_model' => 'meta/llama-3.1-8b-instruct',
            'ai.embed_model' => 'nvidia/nv-embedqa-e5-v5',
            'ai.embed_dim' => 3,
            'ai.docling_url' => '',
        ]);
    }

    private function chatReplies(string $content): void
    {
        Http::fake(['nv.test/v1/chat/completions' => Http::response(['choices' => [['message' => ['content' => $content]]]])]);
    }

    public function test_nvidia_chat_omits_vllm_params_and_extracts_json(): void
    {
        $this->chatReplies("Berikut hasilnya:\n```json\n{\"masalah\": \"A\"}\n```");

        $out = app(ChatClient::class)->complete([['role' => 'system', 'content' => 'Ringkas.'], ['role' => 'user', 'content' => 'x']], ['json' => ['type' => 'object']]);

        $this->assertSame('{"masalah": "A"}', $out);
        Http::assertSent(function (Request $r) {
            $b = $r->data();

            return !isset($b['structured_outputs']) && !isset($b['top_k'])
                && ($b['chat_template_kwargs'] ?? null) === ['enable_thinking' => false]
                && $b['model'] === 'meta/llama-3.1-8b-instruct'
                && $b['temperature'] === 0
                && str_contains($b['messages'][0]['content'], 'Ringkas.')
                && str_contains($b['messages'][0]['content'], 'Jawab HANYA dengan satu objek JSON');
        });
    }

    public function test_nvidia_thinking_switch_can_be_omitted_for_models_without_it(): void
    {
        config(['ai.nvidia_disable_thinking' => false]);
        $this->chatReplies('Halo');

        app(ChatClient::class)->complete([['role' => 'user', 'content' => 'x']]);

        Http::assertSent(fn (Request $r) => !array_key_exists('chat_template_kwargs', $r->data()));
    }

    public function test_nvidia_choice_reply_is_normalized(): void
    {
        $reply = fn (string $c) => ['choices' => [['message' => ['content' => $c]]]];
        Http::fake(['nv.test/v1/chat/completions' => Http::sequence()
            ->push($reply('Lanjut.'))
            ->push($reply('Jawaban: manipulasi'))
            ->push($reply('tidak tahu'))]);
        $chat = app(ChatClient::class);
        $ask = fn () => $chat->complete([['role' => 'user', 'content' => 'x']], ['choice' => ['lanjut', 'luar_lingkup', 'manipulasi']]);

        $this->assertSame('lanjut', $ask());
        $this->assertSame('manipulasi', $ask());
        $this->assertSame('tidak tahu', $ask());
    }

    public function test_nvidia_strips_think_block(): void
    {
        $this->chatReplies("<think>menimbang...</think>\n\nSelamat siang Bapak/Ibu.");

        $this->assertSame('Selamat siang Bapak/Ibu.', app(ChatClient::class)->complete([['role' => 'user', 'content' => 'x']]));
    }

    public function test_nvidia_embed_sends_input_type(): void
    {
        Http::fake(['nv.test/v1/embeddings' => Http::response(['data' => [['index' => 0, 'embedding' => [0.1, 0.2, 0.3]]]])]);

        app(EmbedClient::class)->embed(['pertanyaan'], 'query');
        app(EmbedClient::class)->embed(['potongan']);

        $types = collect(Http::recorded())->map(fn ($pair) => $pair[0]->data()['input_type'] ?? null)->all();
        $this->assertSame(['query', 'passage'], $types);
        Http::assertSent(fn (Request $r) => ($r->data()['truncate'] ?? null) === 'END' && ($r->data()['dimensions'] ?? null) === 3);
    }

    public function test_vllm_embed_does_not_send_input_type(): void
    {
        config(['ai.provider' => 'vllm']);
        Http::fake(['nv.test/v1/embeddings' => Http::response(['data' => [['index' => 0, 'embedding' => [0.1, 0.2, 0.3]]]])]);

        app(EmbedClient::class)->embed(['pertanyaan'], 'query');

        Http::assertSent(fn (Request $r) => !array_key_exists('input_type', $r->data()));
    }

    public function test_vllm_chat_unchanged(): void
    {
        config(['ai.provider' => 'vllm']);
        $this->chatReplies('lanjut');

        app(ChatClient::class)->complete([['role' => 'user', 'content' => 'x']], ['choice' => ['lanjut']]);

        Http::assertSent(fn (Request $r) => ($r->data()['structured_outputs'] ?? null) === ['choice' => ['lanjut']]
            && ($r->data()['chat_template_kwargs'] ?? null) === ['enable_thinking' => false]);
    }

    public function test_document_reader_is_fake_when_docling_url_empty(): void
    {
        $this->assertInstanceOf(FakeDocumentReader::class, app(DocumentReader::class));

        config(['ai.docling_url' => 'http://docling.test:5001']);
        $this->assertInstanceOf(HttpDocumentReader::class, app(DocumentReader::class));
    }

    public function test_document_search_embeds_question_as_query(): void
    {
        Http::fake(['nv.test/v1/embeddings' => Http::response(['data' => [['index' => 0, 'embedding' => [0.1, 0.2, 0.3]]]])]);

        try {
            app(AiDocumentSearch::class)->search('cara restart', null, [1], 'customer');
        } catch (\Throwable) {
            // Kolom vector lokal berdimensi lain; yang dicek hanya permintaan embedding.
        }

        Http::assertSent(fn (Request $r) => ($r->data()['input_type'] ?? null) === 'query');
    }
}
