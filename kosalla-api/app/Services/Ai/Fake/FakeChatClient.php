<?php

namespace App\Services\Ai\Fake;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\ChatClient;

/** Server AI palsu: dipakai test dan uji browser lokal (AI_DRIVER=fake). */
class FakeChatClient implements ChatClient
{
    /** @var list<string> antrean jawaban; kosong → jawaban contoh */
    public array $replies = [];

    /** @var list<array{messages:array,opts:array}> */
    public array $calls = [];

    public bool $fail = false;

    public bool $up = true;

    public function complete(array $messages, array $opts = []): string
    {
        $this->calls[] = ['messages' => $messages, 'opts' => $opts];
        if ($this->fail) {
            throw new AiUnavailable('Server AI palsu disetel gagal.');
        }
        if ($this->replies !== []) {
            return array_shift($this->replies);
        }

        if (isset($opts['json'])) {
            // JSON contoh dari skema, supaya uji browser fitur berbasis JSON (ringkasan, draf, topik) berjalan.
            return (string) json_encode(self::sample($opts['json'], 'nilai'));
        }

        return isset($opts['choice']) ? (string) $opts['choice'][0] : 'Jawaban contoh dari AI palsu.';
    }

    /** Contoh nilai dari skema JSON: string → teks contoh, angka → 1, array → satu item, union → null. */
    private static function sample(array $schema, string $name): mixed
    {
        if (($schema['type'] ?? null) === 'object') {
            $out = [];
            foreach ((array) ($schema['properties'] ?? []) as $key => $prop) {
                $out[$key] = self::sample((array) $prop, (string) $key);
            }

            return (object) $out;
        }

        return match ($schema['type'] ?? null) {
            'string' => "Contoh {$name} dari AI palsu.",
            'integer', 'number' => 1,
            'boolean' => false,
            'array' => [self::sample((array) ($schema['items'] ?? []), $name)],
            default => null,
        };
    }

    public function ping(): bool
    {
        return $this->up;
    }
}
