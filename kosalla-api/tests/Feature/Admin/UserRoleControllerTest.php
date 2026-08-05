<?php

namespace Tests\Feature\Admin;

use App\Models\User;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\Feature\ApiTestCase;

class UserRoleControllerTest extends ApiTestCase
{
    /**
     * Siapkan role Spatie (guard 'web' sesuai default auth) + bersihkan cache
     * permission agar role yang baru dibuat langsung terbaca.
     */
    private function seedSpatieRoles(): void
    {
        foreach (['super-admin', 'engineer-manager', 'engineer-staff'] as $name) {
            Role::findOrCreate($name, 'web');
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function test_guest_cannot_set_engineer_role(): void
    {
        $target = User::factory()->create();

        $this->postJson("/api/admin/users/{$target->id}/role", ['role' => 'engineer-staff'])
            ->assertStatus(401);
    }

    public function test_superadmin_can_set_engineer_role(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin'); // guard FormRequest: hasRole('super-admin')

        $target = User::factory()->create();

        $this->postJson("/api/admin/users/{$target->id}/role", ['role' => 'engineer-manager'])
            ->assertOk()
            ->assertJsonPath('message', 'Role updated')
            ->assertJsonPath('user_id', $target->id)
            ->assertJsonFragment(['roles' => ['engineer-manager']]);

        $this->assertTrue($target->fresh()->hasRole('engineer-manager'));
    }

    public function test_set_engineer_role_rejects_invalid_role(): void
    {
        $this->seedSpatieRoles();

        $admin = $this->actingAsRole('superadmin');
        $admin->assignRole('super-admin');

        $target = User::factory()->create();

        $this->postJson("/api/admin/users/{$target->id}/role", ['role' => 'not-a-role'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }

    public function test_user_without_super_admin_role_is_forbidden(): void
    {
        $this->seedSpatieRoles();

        // Master role superadmin lolos middleware, tapi tanpa Spatie 'super-admin'
        // FormRequest::authorize() menolak → 403.
        $this->actingAsRole('superadmin');

        $target = User::factory()->create();

        $this->postJson("/api/admin/users/{$target->id}/role", ['role' => 'engineer-staff'])
            ->assertStatus(403);
    }
}
