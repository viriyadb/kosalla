<?php

namespace Tests\Feature\Portal;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use Tests\Feature\ApiTestCase;

class PortalTeamLeadControllerTest extends ApiTestCase
{
    public function test_guest_cannot_list_team_leads(): void
    {
        $this->getJson('/api/portal/team-leads')->assertStatus(401);
    }

    public function test_index_returns_team_leads_of_teams_attached_to_org(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Active team attached to the org.
        $team = TeamGroup::factory()->create(['name' => 'Network Team', 'is_active' => true]);
        $org->teamGroups()->attach($team->id);

        // Active team-lead member.
        $lead = User::factory()->create(['name' => 'Lead One', 'email' => 'lead1@example.com']);
        $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        // A non-lead member should be excluded.
        $engineer = User::factory()->create(['name' => 'Engineer', 'email' => 'eng@example.com']);
        $team->users()->attach($engineer->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $this->getJson('/api/portal/team-leads')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $lead->id)
            ->assertJsonPath('data.0.name', 'Lead One')
            ->assertJsonPath('data.0.email', 'lead1@example.com')
            ->assertJsonPath('data.0.team_group_name', 'Network Team')
            ->assertJsonMissing(['id' => $engineer->id]);
    }

    public function test_index_returns_empty_when_user_has_no_organization(): void
    {
        $this->actingAsRole('custstaff', ['organization_id' => null]);

        $this->getJson('/api/portal/team-leads')
            ->assertOk()
            ->assertExactJson(['data' => []]);
    }

    public function test_index_excludes_team_leads_from_unattached_teams(): void
    {
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        // Team NOT attached to the org.
        $team = TeamGroup::factory()->create(['name' => 'Other Team', 'is_active' => true]);
        $lead = User::factory()->create(['name' => 'Hidden Lead']);
        $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        $this->getJson('/api/portal/team-leads')
            ->assertOk()
            ->assertExactJson(['data' => []]);
    }
}
