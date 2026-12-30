<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * Jawaban API tidak boleh tersimpan di browser. Web mengandalkan ini: fetch-nya tidak lagi memakai
 * mode no-store supaya preflight bisa diingat. Rute di bawah tidak menyentuh database.
 */
class NoStoreApiResponseTest extends TestCase
{
    public function test_api_responses_are_never_stored_by_the_browser(): void
    {
        $res = $this->getJson('/api/auth/me')->assertUnauthorized();

        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
    }

    public function test_successful_api_responses_are_never_stored_either(): void
    {
        \Illuminate\Support\Facades\Route::middleware('api')->get('/api/_uji-no-store', fn () => response()->json(['ok' => true]));

        $res = $this->getJson('/api/_uji-no-store')->assertOk();

        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
    }
}
