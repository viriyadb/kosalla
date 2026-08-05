<?php

namespace Tests\Feature;

use App\Models\MasterRole;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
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

    /**
     * Id kanonik master role (mengikuti konvensi produksi & FormRequest yg cek
     * master_role_id === 1 utk superadmin).
     */
    protected array $roleIds = [
        'superadmin' => 1,
        'viriyastaff' => 2,
        'custstaff' => 3,
    ];

    protected function setUp(): void
    {
        parent::setUp();

        // Seed master role kanonik (id 1/2/3) agar user ber-master_role_id
        // apa pun tidak melanggar FK. Di dalam transaksi -> ikut rollback.
        foreach ($this->roleIds as $name => $id) {
            if (! MasterRole::find($id)) {
                MasterRole::forceCreate(['id' => $id, 'name' => $name]);
            }
        }

        // Insert id eksplisit tidak memajukan sequence Postgres. Di DB fresh (CI),
        // MasterRole::factory() (tanpa id) bisa mengambil nextval=1 dan bentrok
        // dengan id kanonik. Majukan sequence agar id berikutnya > 3.
        DB::statement(
            "SELECT setval(pg_get_serial_sequence('master_roles','id'), GREATEST((SELECT MAX(id) FROM master_roles), 3))"
        );
    }

    /** Buat user dengan master role tertentu (custstaff|viriyastaff|superadmin). */
    protected function userWithRole(string $roleName, array $attrs = []): User
    {
        $id = $this->roleIds[$roleName] ?? null;

        if ($id !== null) {
            $role = MasterRole::find($id) ?? MasterRole::forceCreate(['id' => $id, 'name' => $roleName]);
        } else {
            $role = MasterRole::firstOrCreate(['name' => $roleName]);
        }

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
