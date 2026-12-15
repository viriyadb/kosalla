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
            // JSON contoh dari skema, supaya uji browser fitur berbasis JSON (ringkasan, draf tiket) berjalan.
            $sample = [];
            foreach ((array) ($opts['json']['properties'] ?? []) as $name => $p) {
                $sample[$name] = ($p['type'] ?? null) === 'string' ? "Contoh {$name} dari AI palsu." : null;
            }

            return (string) json_encode((object) $sample);
        }

        return isset($opts['choice']) ? (string) $opts['choice'][0] : 'Jawaban contoh dari AI palsu.';
    }

    public function ping(): bool
    {
        return $this->up;
    }
}
