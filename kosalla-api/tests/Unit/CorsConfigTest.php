<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * config/cors.php membaca daftar origin dari env CORS_ALLOWED_ORIGINS
 * (dipisah koma). Bila env kosong/tidak ada, daftar bawaan dipakai.
 */
class CorsConfigTest extends TestCase
{
    private const DEFAULT_ORIGINS = [
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'https://kosalla.viriyadb.com',
    ];

    protected function tearDown(): void
    {
        $this->setEnv(null);
        parent::tearDown();
    }

    private function setEnv(?string $value): void
    {
        if ($value === null) {
            putenv('CORS_ALLOWED_ORIGINS');
            unset($_ENV['CORS_ALLOWED_ORIGINS'], $_SERVER['CORS_ALLOWED_ORIGINS']);

            return;
        }

        putenv('CORS_ALLOWED_ORIGINS='.$value);
        $_ENV['CORS_ALLOWED_ORIGINS'] = $value;
        $_SERVER['CORS_ALLOWED_ORIGINS'] = $value;
    }

    private function loadOrigins(): array
    {
        $config = require __DIR__.'/../../config/cors.php';

        return $config['allowed_origins'];
    }

    public function test_default_origins_when_env_missing(): void
    {
        $this->setEnv(null);

        $this->assertSame(self::DEFAULT_ORIGINS, $this->loadOrigins());
    }

    public function test_default_origins_when_env_empty(): void
    {
        $this->setEnv('');

        $this->assertSame(self::DEFAULT_ORIGINS, $this->loadOrigins());
    }

    public function test_default_origins_when_env_only_commas_and_spaces(): void
    {
        $this->setEnv(' , ,');

        $this->assertSame(self::DEFAULT_ORIGINS, $this->loadOrigins());
    }

    public function test_origins_read_from_env_trimmed_and_without_empty(): void
    {
        $this->setEnv(' https://baru.kosalla.viriyadb.com , ,https://kosalla.viriyadb.com,');

        $this->assertSame(
            ['https://baru.kosalla.viriyadb.com', 'https://kosalla.viriyadb.com'],
            $this->loadOrigins(),
        );
    }

    public function test_single_origin_from_env(): void
    {
        $this->setEnv('https://baru.kosalla.viriyadb.com');

        $this->assertSame(['https://baru.kosalla.viriyadb.com'], $this->loadOrigins());
    }
}
