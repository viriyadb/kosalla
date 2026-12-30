<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * Preflight OPTIONS dijawab HandleCors sebelum rute, jadi tes ini tidak butuh database.
 */
class CorsPreflightTest extends TestCase
{
    public function test_browser_may_remember_preflight_for_two_hours(): void
    {
        config(['cors.allowed_origins' => ['https://kosalla.viriyadb.com']]);

        $res = $this->call('OPTIONS', '/api/auth/me', [], [], [], [
            'HTTP_ORIGIN' => 'https://kosalla.viriyadb.com',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'authorization',
        ]);

        $res->assertNoContent();
        // 7200 detik = batas atas Chrome; nilai lebih besar tidak berpengaruh di sana.
        $res->assertHeader('Access-Control-Max-Age', '7200');
        $res->assertHeader('Access-Control-Allow-Origin', 'https://kosalla.viriyadb.com');
        $res->assertHeader('Access-Control-Allow-Credentials', 'true');
    }
}
