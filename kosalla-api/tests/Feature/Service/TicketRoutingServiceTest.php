<?php

namespace Tests\Feature\Service;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Services\TicketRoutingService;
use Tests\Feature\ApiTestCase;

class TicketRoutingServiceTest extends ApiTestCase
{
    private function service(): TicketRoutingService
    {
        return app(TicketRoutingService::class);
    }

    public function test_resolves_team_group_by_category_case_insensitive(): void
    {
        $org = Organization::factory()->create();
        $team = TeamGroup::factory()->create([
            'is_active' => true,
            'organization_id' => $org->id,
            'handles_category' => 'hardware',
        ]);

        // Category casing/whitespace should not matter.
        $this->assertSame($team->id, $this->service()->resolveTeamGroup('  HARDWARE ', $org->id));
    }

    public function test_prefers_org_specific_over_global(): void
    {
        $org = Organization::factory()->create();

        $global = TeamGroup::factory()->create([
            'is_active' => true,
            'organization_id' => null,
            'handles_category' => 'software',
        ]);
        $specific = TeamGroup::factory()->create([
            'is_active' => true,
            'organization_id' => $org->id,
            'handles_category' => 'software',
        ]);

        $this->assertSame($specific->id, $this->service()->resolveTeamGroup('software', $org->id));

        // Ensure the global team is what we fall back to (sanity on setup).
        $this->assertNotSame($global->id, $specific->id);
    }

    public function test_falls_back_to_global_when_no_org_specific_match(): void
    {
        $org = Organization::factory()->create();
        $global = TeamGroup::factory()->create([
            'is_active' => true,
            'organization_id' => null,
            'handles_category' => 'network',
        ]);

        $this->assertSame($global->id, $this->service()->resolveTeamGroup('network', $org->id));
    }

    public function test_returns_null_for_empty_category(): void
    {
        $org = Organization::factory()->create();
        TeamGroup::factory()->create([
            'is_active' => true,
            'organization_id' => $org->id,
            'handles_category' => 'hardware',
        ]);

        $this->assertNull($this->service()->resolveTeamGroup(null, $org->id));
        $this->assertNull($this->service()->resolveTeamGroup('   ', $org->id));
    }

    public function test_ignores_inactive_team_groups(): void
    {
        $org = Organization::factory()->create();
        TeamGroup::factory()->create([
            'is_active' => false,
            'organization_id' => $org->id,
            'handles_category' => 'hardware',
        ]);

        $this->assertNull($this->service()->resolveTeamGroup('hardware', $org->id));
    }
}
