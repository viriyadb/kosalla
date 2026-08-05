<?php

namespace Tests\Feature\Admin;

use App\Models\TeamGroup;
use App\Models\User;
use Tests\Feature\ApiTestCase;

class TeamManagementControllerTest extends ApiTestCase
{
    public function test_guest_cannot_assign_user_to_team(): void
    {
        $teamGroup = TeamGroup::factory()->create();
        $user = User::factory()->create();

        $this->postJson('/api/admin/team-groups/assign', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
        ])->assertStatus(401);
    }

    public function test_assigns_user_to_team_with_role(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $user = User::factory()->create();

        $this->postJson('/api/admin/team-groups/assign', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
            'role'          => 'engineer-manager',
            'is_active'     => true,
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Assigned successfully');

        $this->assertDatabaseHas('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
            'role'          => 'engineer-manager',
            'is_active'     => true,
        ]);
    }

    public function test_assigns_user_defaults_role_to_engineer_staff(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $user = User::factory()->create();

        $this->postJson('/api/admin/team-groups/assign', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
        ])->assertOk();

        $this->assertDatabaseHas('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
            'role'          => 'engineer-staff',
            'is_active'     => true,
        ]);
    }

    public function test_assign_validates_required_fields(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/team-groups/assign', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['team_group_id', 'user_id']);
    }

    public function test_assign_rejects_nonexistent_references(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/team-groups/assign', [
            'team_group_id' => 999999,
            'user_id'       => 999999,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['team_group_id', 'user_id']);
    }

    public function test_assign_rejects_invalid_role(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $user = User::factory()->create();

        $this->postJson('/api/admin/team-groups/assign', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $user->id,
            'role'          => 'team-lead', // not allowed by this endpoint's rule
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }
}
