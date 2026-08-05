<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class SmokeTest extends TestCase
{
    use DatabaseTransactions;

    /** Membuktikan koneksi DB test (pgsql kosalla_test) + schema termuat. */
    public function test_database_connection_and_schema(): void
    {
        $this->assertDatabaseMissing('users', ['email' => 'nobody@example.invalid']);
    }
}
