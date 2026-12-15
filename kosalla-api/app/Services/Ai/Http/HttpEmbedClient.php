<?php

namespace App\Services\Ai\Http;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\EmbedClient;
use Illuminate\Support\Facades\Http;
use Throwable;

/** Model "ingatan" (embedding) di vllm-embed, endpoint OpenAI `/embeddings`. */
class HttpEmbedClient implements EmbedClient
{
    public function embed(array $texts): array
    {
        if ($texts === []) {
            return [];
        }

        try {
            $res = Http::withToken((string) config('ai.api_key'))
                ->timeout((int) config('ai.timeout'))
                ->acceptJson()
                ->post(config('ai.embed_base_url') . '/embeddings', [
                    'model' => config('ai.embed_model'),
                    'input' => array_values($texts),
                ]);
        } catch (Throwable $e) {
            throw new AiUnavailable('Server embedding tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
        }

        $rows = $res->successful() ? $res->json('data') : null;
        if (!is_array($rows) || count($rows) !== count($texts)) {
            throw new AiUnavailable('Server embedding tidak memberi hasil (HTTP ' . $res->status() . ').');
        }

        usort($rows, fn ($a, $b) => ($a['index'] ?? 0) <=> ($b['index'] ?? 0));

        return array_map(fn ($r) => array_map('floatval', $r['embedding'] ?? []), $rows);
    }
}
