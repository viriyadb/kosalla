<?php

namespace App\Services\Ai\Fake;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\EmbedClient;

/** Embedding palsu: vektor deterministik dari hash teks, panjang ai.embed_dim. */
class FakeEmbedClient implements EmbedClient
{
    public bool $fail = false;

    public function embed(array $texts, string $purpose = 'passage'): array
    {
        if ($this->fail) {
            throw new AiUnavailable('Embedding palsu disetel gagal.');
        }

        $dim = max(1, (int) config('ai.embed_dim', 1024));

        return array_map(function (string $text) use ($dim) {
            $seed = crc32($text);
            $vec = [];
            for ($i = 0; $i < $dim; $i++) {
                $vec[] = (($seed * ($i + 1)) % 1000) / 1000;
            }

            return $vec;
        }, array_values($texts));
    }
}
