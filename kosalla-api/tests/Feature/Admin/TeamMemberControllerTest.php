<?php

namespace Tests\Feature\Admin;

use App\Models\TeamGroup;
use App\Models\User;
use Tests\Feature\ApiTestCase;

class TeamMemberControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_members(): void
    {
        $teamGroup = TeamGroup::factory()->create();

        $this->getJson("/api/admin/team-groups/{$teamGroup->id}/members")
            ->assertStatus(401);
    }

    public function test_guest_cannot_list_all_users(): void
    {
        $this->getJson('/api/admin/users/all')->assertStatus(401);
    }

    public function test_index_lists_team_members(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $member = $this->userWithRole('viriyastaff', ['name' => 'Zeta Member']);

        $teamGroup->users()->attach($member->id, ['role' => 'engineer-manager', 'is_active' => true]);

        $this->getJson("/api/admin/team-groups/{$teamGroup->id}/members")
            ->assertOk()
            ->assertJsonPath('team_group.id', $teamGroup->id)
            ->assertJsonStructure([
                'team_group' => ['id', 'name', 'code'],
                'members'    => [['id', 'name', 'email', 'role', 'is_active']],
            ])
            ->assertJsonFragment([
                'id'   => $member->id,
                'name' => 'Zeta Member',
                'role' => 'engineer-manager',
            ]);
    }

    public function test_store_adds_internal_staff_member(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        // master_role_id = 2 (viriyastaff) → internal staff allowed
        $candidate = $this->userWithRole('viriyastaff');

        $this->postJson("/api/admin/team-groups/{$teamGroup->id}/members", [
            'user_id' => $candidate->id,
            'role'    => 'engineer-manager',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Member added');

        $this->assertDatabaseHas('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $candidate->id,
            'role'          => 'engineer-manager',
        ]);
    }

    public function test_store_defaults_role_to_engineer_staff(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $candidate = $this->userWithRole('viriyastaff');

        $this->postJson("/api/admin/team-groups/{$teamGroup->id}/members", [
            'user_id' => $candidate->id,
        ])->assertOk();

        $this->assertDatabaseHas('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $candidate->id,
            'role'          => 'engineer-staff',
        ]);
    }

    public function test_store_rejects_non_internal_staff(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        // master_role_id = 3 (custstaff) → not allowed
        $candidate = $this->userWithRole('custstaff');

        $this->postJson("/api/admin/team-groups/{$teamGroup->id}/members", [
            'user_id' => $candidate->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);

        $this->assertDatabaseMissing('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $candidate->id,
        ]);
    }

    public function test_store_validates_required_user_id(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();

        $this->postJson("/api/admin/team-groups/{$teamGroup->id}/members", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    public function test_store_rejects_invalid_role(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $candidate = $this->userWithRole('viriyastaff');

        $this->postJson("/api/admin/team-groups/{$teamGroup->id}/members", [
            'user_id' => $candidate->id,
            'role'    => 'not-a-role',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }

    public function test_update_changes_member_role_and_status(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $member = $this->userWithRole('viriyastaff');
        $teamGroup->users()->attach($member->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $this->putJson("/api/admin/team-groups/{$teamGroup->id}/members/{$member->id}", [
            'role'      => 'team-lead',
            'is_active' => false,
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Member updated');

        $this->assertDatabaseHas('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $member->id,
            'role'          => 'team-lead',
            'is_active'     => false,
        ]);
    }

    public function test_update_returns_404_for_non_member(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $user = $this->userWithRole('viriyastaff');

        $this->putJson("/api/admin/team-groups/{$teamGroup->id}/members/{$user->id}", [
            'role' => 'team-lead',
        ])->assertStatus(404);
    }

    public function test_destroy_removes_member(): void
    {
        $this->actingAsRole('superadmin');
        $teamGroup = TeamGroup::factory()->create();
        $member = $this->userWithRole('viriyastaff');
        $teamGroup->users()->attach($member->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $this->deleteJson("/api/admin/team-groups/{$teamGroup->id}/members/{$member->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Member removed');

        $this->assertDatabaseMissing('team_group_user', [
            'team_group_id' => $teamGroup->id,
            'user_id'       => $member->id,
        ]);
    }

    public function test_users_lists_all_users(): void
    {
        $this->actingAsRole('superadmin');
        $user = User::factory()->create(['name' => 'Directory User']);

        $this->getJson('/api/admin/users/all')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'email', 'master_role_id']]])
            ->assertJsonFragment(['id' => $user->id, 'name' => 'Directory User']);
    }
}
