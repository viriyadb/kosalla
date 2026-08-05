<?php

namespace Tests\Feature\Admin;

use App\Models\Organization;
use App\Models\TeamGroup;
use Tests\Feature\ApiTestCase;

class TeamGroupControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_team_groups(): void
    {
        $this->getJson('/api/admin/team-groups')->assertStatus(401);
    }

    public function test_index_returns_paginated_team_groups(): void
    {
        $this->actingAsRole('superadmin');

        TeamGroup::factory()->create(['name' => 'Alpha Team']);
        TeamGroup::factory()->create(['name' => 'Beta Team']);

        $this->getJson('/api/admin/team-groups')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [['id', 'name', 'code', 'is_active']],
                'current_page',
                'total',
            ])
            ->assertJsonFragment(['name' => 'Alpha Team']);
    }

    public function test_store_creates_team_group(): void
    {
        $this->actingAsRole('superadmin');

        $org = Organization::factory()->create();

        $res = $this->postJson('/api/admin/team-groups', [
            'name' => 'Support Team',
            'code' => 'TG-SUPPORT',
            'is_active' => true,
            'organization_id' => $org->id,
            'handles_category' => 'hardware',
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('name', 'Support Team')
            ->assertJsonPath('code', 'TG-SUPPORT')
            ->assertJsonPath('organization.id', $org->id);

        $this->assertDatabaseHas('team_groups', [
            'name' => 'Support Team',
            'code' => 'TG-SUPPORT',
            'organization_id' => $org->id,
        ]);
    }

    public function test_store_creates_team_group_without_organization(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/team-groups', [
            'name' => 'Standalone Team',
            'code' => 'TG-STANDALONE',
        ])->assertStatus(201)
            ->assertJsonPath('name', 'Standalone Team');

        $this->assertDatabaseHas('team_groups', [
            'code' => 'TG-STANDALONE',
            'organization_id' => null,
        ]);
    }

    public function test_store_validation_error_when_name_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/team-groups', [
            'code' => 'TG-NONAME',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_validation_error_on_duplicate_code(): void
    {
        $this->actingAsRole('superadmin');

        TeamGroup::factory()->create(['code' => 'TG-DUPE']);

        $this->postJson('/api/admin/team-groups', [
            'name' => 'Duplicate Code Team',
            'code' => 'TG-DUPE',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['code']);
    }

    public function test_show_returns_team_group_with_organization(): void
    {
        $this->actingAsRole('superadmin');

        $tg = TeamGroup::factory()->create(['name' => 'Shown Team']);

        $this->getJson('/api/admin/team-groups/' . $tg->id)
            ->assertOk()
            ->assertJsonPath('id', $tg->id)
            ->assertJsonPath('name', 'Shown Team');
    }

    public function test_update_changes_team_group(): void
    {
        $this->actingAsRole('superadmin');

        $tg = TeamGroup::factory()->create(['name' => 'Old Team Name']);

        $this->putJson('/api/admin/team-groups/' . $tg->id, [
            'name' => 'Updated Team Name',
        ])->assertOk()
            ->assertJsonPath('name', 'Updated Team Name');

        $this->assertDatabaseHas('team_groups', [
            'id' => $tg->id,
            'name' => 'Updated Team Name',
        ]);
    }

    public function test_update_keeps_own_code_unique_rule(): void
    {
        $this->actingAsRole('superadmin');

        $tg = TeamGroup::factory()->create(['code' => 'TG-KEEP']);

        // Re-submitting its own code must not trigger the unique rule.
        $this->putJson('/api/admin/team-groups/' . $tg->id, [
            'name' => 'Same Code Team',
            'code' => 'TG-KEEP',
        ])->assertOk()
            ->assertJsonPath('code', 'TG-KEEP');
    }

    public function test_destroy_deletes_team_group(): void
    {
        $this->actingAsRole('superadmin');

        $tg = TeamGroup::factory()->create();

        $this->deleteJson('/api/admin/team-groups/' . $tg->id)
            ->assertOk()
            ->assertJsonPath('message', 'Team group deleted');

        $this->assertDatabaseMissing('team_groups', ['id' => $tg->id]);
    }
}
