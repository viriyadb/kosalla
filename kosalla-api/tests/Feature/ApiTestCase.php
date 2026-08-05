<?php

namespace Tests\Feature;

use App\Models\MasterRole;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Base untuk Feature test API.
 * - DatabaseTransactions: tiap test rollback (DB test sudah ter-migrate sebelumnya).
 * - Helper auth: bikin user dgn master role + Sanctum::actingAs.
 */
abstract class ApiTestCase extends TestCase
{
    use DatabaseTransactions;

    /** Buat user dengan master role tertentu (custstaff|viriyastaff|superadmin). */
    protected function userWithRole(string $roleName, array $attrs = []): User
    {
        $role = MasterRole::firstOrCreate(['name' => $roleName]);

        return User::factory()->create(array_merge(['master_role_id' => $role->id], $attrs));
    }

    /** Buat user dgn role lalu autentikasi via Sanctum. Mengembalikan user. */
    protected function actingAsRole(string $roleName, array $attrs = []): User
    {
        $user = $this->userWithRole($roleName, $attrs);
        Sanctum::actingAs($user);

        return $user;
    }
}
