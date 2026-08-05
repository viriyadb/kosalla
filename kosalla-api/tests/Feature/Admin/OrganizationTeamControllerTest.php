<?php

namespace Tests\Feature\Admin;

use App\Models\Organization;
use App\Models\TeamGroup;
use Tests\Feature\ApiTestCase;

class OrganizationTeamControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_organization_teams(): void
    {
        $org = Organization::factory()->create();

        $this->getJson("/api/admin/organizations/{$org->id}/teams")
            ->assertStatus(401);
    }

    public function test_index_returns_attached_and_available_teams(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $attached = TeamGroup::factory()->create(['name' => 'Attached Team']);
        $available = TeamGroup::factory()->create(['name' => 'Available Team']);

        $org->teamGroups()->attach($attached->id);

        $this->getJson("/api/admin/organizations/{$org->id}/teams")
            ->assertOk()
            ->assertJsonStructure([
                'attached'  => [['id', 'name', 'code', 'is_active']],
                'available' => [['id', 'name', 'code', 'is_active']],
            ])
            ->assertJsonFragment(['id' => $attached->id, 'name' => 'Attached Team'])
            ->assertJsonFragment(['id' => $available->id, 'name' => 'Available Team']);
    }

    public function test_store_attaches_team_to_organization(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $teamGroup = TeamGroup::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/teams", [
            'team_group_id' => $teamGroup->id,
        ])
            ->assertStatus(201)
            ->assertJsonPath('message', 'Tim berhasil di-attach ke organisasi')
            ->assertJsonFragment(['id' => $teamGroup->id]);

        $this->assertDatabaseHas('organization_team_groups', [
            'organization_id' => $org->id,
            'team_group_id'   => $teamGroup->id,
        ]);
    }

    public function test_store_validates_team_group_id(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();

        $this->postJson("/api/admin/organizations/{$org->id}/teams", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['team_group_id']);
    }

    public function test_destroy_detaches_team_from_organization(): void
    {
        $this->actingAsRole('superadmin');
        $org = Organization::factory()->create();
        $teamGroup = TeamGroup::factory()->create();
        $org->teamGroups()->attach($teamGroup->id);

        $this->deleteJson("/api/admin/organizations/{$org->id}/teams/{$teamGroup->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Tim berhasil di-detach dari organisasi');

        $this->assertDatabaseMissing('organization_team_groups', [
            'organization_id' => $org->id,
            'team_group_id'   => $teamGroup->id,
        ]);
    }
}
