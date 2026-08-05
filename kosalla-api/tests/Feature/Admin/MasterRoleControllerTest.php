<?php

namespace Tests\Feature\Admin;

use Illuminate\Support\Facades\Cache;
use Tests\Feature\ApiTestCase;

class MasterRoleControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_master_roles(): void
    {
        $this->getJson('/api/admin/master-roles')->assertStatus(401);
    }

    public function test_index_returns_master_roles(): void
    {
        Cache::forget('master_roles_all'); // hindari cache basi lintas test
        // superadmin dibuat dgn id 1 oleh helper
        $this->actingAsRole('superadmin');

        $this->getJson('/api/admin/master-roles')
            ->assertOk()
            ->assertJsonFragment(['name' => 'superadmin']);
    }
}
