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
        $nvidia = config('ai.provider') === 'nvidia';
        $body = $nvidia ? $this->nvidiaBody($messages, $opts) : $this->vllmBody($messages, $opts);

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

        return $nvidia ? self::tidyNvidia($content, $opts) : $content;
    }

    /** vLLM server Viriya (meniru ROSA): Qwen3 tanpa berpikir, batasan lewat `structured_outputs`. */
    private function vllmBody(array $messages, array $opts): array
    {
        $body = [
            'model' => config('ai.chat_model'),
            'messages' => $messages,
            'stream' => false,
            'chat_template_kwargs' => ['enable_thinking' => false],
            'temperature' => self::constrained($opts) ? 0 : 0.3,
            'top_p' => 0.8,
            'top_k' => 20,
            'max_tokens' => self::maxTokens($opts),
        ];
        if (isset($opts['choice'])) {
            $body['structured_outputs'] = ['choice' => array_values($opts['choice'])];
        } elseif (isset($opts['json'])) {
            $body['structured_outputs'] = ['json' => $opts['json']];
        }

        return $body;
    }

    /**
     * API NVIDIA (uji lokal): hanya parameter OpenAI standar. Batasan pilihan/JSON
     * disampaikan sebagai instruksi tambahan di pesan sistem, lalu jawaban dirapikan.
     */
    private function nvidiaBody(array $messages, array $opts): array
    {
        $rule = isset($opts['choice'])
            ? 'Jawab HANYA dengan salah satu kata berikut, tanpa teks lain: ' . implode(', ', $opts['choice']) . '.'
            : (isset($opts['json'])
                ? 'Jawab HANYA dengan satu objek JSON valid sesuai format yang diminta, tanpa teks lain dan tanpa ```. Skema: '
                    . json_encode($opts['json'], JSON_UNESCAPED_UNICODE)
                : null);

        if ($rule !== null) {
            if (($messages[0]['role'] ?? null) === 'system') {
                $messages[0]['content'] .= "\n\n" . $rule;
            } else {
                array_unshift($messages, ['role' => 'system', 'content' => $rule]);
            }
        }

        $body = [
            'model' => config('ai.chat_model'),
            'messages' => $messages,
            'stream' => false,
            'temperature' => self::constrained($opts) ? 0 : 0.3,
            'top_p' => 0.8,
            'max_tokens' => self::maxTokens($opts),
        ];
        if (config('ai.nvidia_disable_thinking', true)) {
            $body['chat_template_kwargs'] = ['enable_thinking' => false];
        }

        return $body;
    }

    /** Buang blok <think>, ambil label pilihan pertama yang disebut, atau objek JSON di dalam teks. */
    private static function tidyNvidia(string $content, array $opts): string
    {
        $text = trim(preg_replace('/<think>.*?<\/think>/is', '', $content));

        if (isset($opts['choice'])) {
            $lower = mb_strtolower($text);
            foreach ($opts['choice'] as $label) {
                if (preg_match('/(^|[^\p{L}_])' . preg_quote(mb_strtolower($label), '/') . '($|[^\p{L}_])/u', $lower)) {
                    return $label;
                }
            }

            return $text;
        }

        if (isset($opts['json'])) {
            $start = strpos($text, '{');
            $end = strrpos($text, '}');

            return $start !== false && $end !== false && $end > $start ? substr($text, $start, $end - $start + 1) : $text;
        }

        return $text;
    }

    private static function constrained(array $opts): bool
    {
        return isset($opts['choice']) || isset($opts['json']);
    }

    private static function maxTokens(array $opts): int
    {
        return (int) ($opts['max_tokens'] ?? (isset($opts['choice']) ? 16 : (isset($opts['json']) ? 3072 : 1536)));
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
