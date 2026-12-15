<?php

namespace App\Services\Ai\Http;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\ChatClient;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Model jawaban di vLLM (OpenAI-compatible). Badan permintaan meniru ROSA
 * (consultation-service/src/integrations/llm.ts): Qwen3 tanpa mode berpikir,
 * pilihan lewat `structured_outputs` (vLLM 0.28 mengabaikan `guided_choice`).
 */
class HttpChatClient implements ChatClient
{
    public function complete(array $messages, array $opts = []): string
    {
        $constrained = isset($opts['choice']) || isset($opts['json']);

        $body = [
            'model' => config('ai.chat_model'),
            'messages' => $messages,
            'stream' => false,
            'chat_template_kwargs' => ['enable_thinking' => false],
            'temperature' => $constrained ? 0 : 0.3,
            'top_p' => 0.8,
            'top_k' => 20,
            'max_tokens' => $opts['max_tokens']
                ?? (isset($opts['choice']) ? 16 : (isset($opts['json']) ? 3072 : 1536)),
        ];
        if (isset($opts['choice'])) {
            $body['structured_outputs'] = ['choice' => array_values($opts['choice'])];
        } elseif (isset($opts['json'])) {
            $body['structured_outputs'] = ['json' => $opts['json']];
        }

        try {
            $res = Http::withToken((string) config('ai.api_key'))
                ->timeout((int) config('ai.timeout'))
                ->acceptJson()
                ->post(config('ai.base_url') . '/chat/completions', $body);
        } catch (Throwable $e) {
            throw new AiUnavailable('Server AI tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
        }

        $content = $res->successful() ? $res->json('choices.0.message.content') : null;
        if (!is_string($content) || trim($content) === '') {
            throw new AiUnavailable('Server AI tidak memberi jawaban (HTTP ' . $res->status() . ').');
        }

        return $content;
    }

    public function ping(): bool
    {
        try {
            return Http::withToken((string) config('ai.api_key'))
                ->timeout(5)
                ->get(config('ai.base_url') . '/models')
                ->successful();
        } catch (Throwable) {
            return false;
        }
    }
}
