<?php

namespace Tests\Feature\Ai;

use App\Services\Ai\Redactor;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** G4 tahap 1 Task 2: sensor ringan — hanya kata sandi, kunci/token, nomor kartu. */
class RedactorTest extends TestCase
{
    public static function cases(): array
    {
        $pem = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----";

        return [
            'password titik dua' => ['password: Rahasia123!', 'password: [DISAMARKAN]'],
            'pwd sama dengan' => ['pwd=abc', 'pwd=[DISAMARKAN]'],
            'passwordnya di kalimat' => ['passwordnya Admin#2026 ya', 'passwordnya [DISAMARKAN] ya'],
            'kata sandi' => ['kata sandi: qwerty', 'kata sandi: [DISAMARKAN]'],
            'bearer' => ['Authorization: Bearer eyJhbGciOi.abc.def', 'Authorization: Bearer [DISAMARKAN]'],
            'api key' => ['api_key=sk-12345abcdef', 'api_key=[DISAMARKAN]'],
            'pem' => ["kunci:\n$pem\nselesai", "kunci:\n[DISAMARKAN]\nselesai"],
            'kartu lulus luhn' => ['kartu 4111 1111 1111 1111', 'kartu [DISAMARKAN]'],
            'angka panjang gagal luhn' => ['tiket 1234567812345678', 'tiket 1234567812345678'],
            'data biasa tidak disentuh' => [
                'email budi@pt.co.id, HP 081234567890, IP 10.0.0.5',
                'email budi@pt.co.id, HP 081234567890, IP 10.0.0.5',
            ],
            'kata password tanpa nilai tetap' => ['lupa password, mohon dibantu', 'lupa password, mohon dibantu'],
            'kata biasa setelah password tetap' => ['cara reset password user kasir', 'cara reset password user kasir'],
        ];
    }

    #[DataProvider('cases')]
    public function test_redacts_only_secrets(string $in, string $out): void
    {
        $this->assertSame($out, Redactor::redact($in));
    }
}
