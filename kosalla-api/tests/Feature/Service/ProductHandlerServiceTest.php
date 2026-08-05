<?php

namespace Tests\Feature\Service;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use App\Services\ProductHandlerService;
use Tests\Feature\ApiTestCase;

class ProductHandlerServiceTest extends ApiTestCase
{
    private function service(): ProductHandlerService
    {
        return app(ProductHandlerService::class);
    }

    /**
     * Build the full happy-path chain:
     * inventory item -> master_product.team_group_id -> team (active),
     * org attached to that team, and an active team-lead user.
     *
     * @return array{org:Organization,team:TeamGroup,item:InventoryItem,lead:User}
     */
    private function buildChain(bool $attachOrg = true, bool $activeTeam = true): array
    {
        $org = Organization::factory()->create();
        $team = TeamGroup::factory()->create(['is_active' => $activeTeam]);

        $mp = MasterProduct::factory()->create(['team_group_id' => $team->id]);
        $item = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'master_product_id' => $mp->id,
        ]);

        if ($attachOrg) {
            $org->teamGroups()->attach($team->id);
        }

        $lead = $this->userWithRole('viriyastaff');
        $team->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);

        return compact('org', 'team', 'item', 'lead');
    }

    public function test_resolve_returns_team_and_active_lead(): void
    {
        ['org' => $org, 'team' => $team, 'item' => $item, 'lead' => $lead] = $this->buildChain();

        $result = $this->service()->resolve($item->id, $org->id);

        $this->assertNotNull($result);
        $this->assertSame((int) $team->id, $result['team_group_id']);
        $this->assertSame($team->name, $result['team_group_name']);
        $this->assertSame((int) $lead->id, $result['lead']['id']);
        $this->assertSame($lead->email, $result['lead']['email']);
    }

    public function test_resolve_team_returns_null_when_org_not_attached(): void
    {
        ['org' => $org, 'item' => $item] = $this->buildChain(attachOrg: false);

        $this->assertNull($this->service()->resolveTeamGroup($item->id, $org->id));
        $this->assertNull($this->service()->resolve($item->id, $org->id));
    }

    public function test_resolve_returns_null_when_item_has_no_master_product(): void
    {
        $org = Organization::factory()->create();
        $item = InventoryItem::factory()->create([
            'organization_id' => $org->id,
            'master_product_id' => null,
        ]);

        $this->assertNull($this->service()->resolveTeamGroup($item->id, $org->id));
    }

    public function test_resolve_returns_null_when_team_inactive(): void
    {
        ['org' => $org, 'item' => $item] = $this->buildChain(activeTeam: false);

        $this->assertNull($this->service()->resolveTeamGroup($item->id, $org->id));
    }

    public function test_is_valid_handler_for_product(): void
    {
        ['org' => $org, 'team' => $team, 'item' => $item, 'lead' => $lead] = $this->buildChain();

        // Active team-lead of the product's PIC team is a valid handler.
        $this->assertTrue($this->service()->isValidHandlerForProduct($lead->id, $item->id, $org->id));

        // A member that is not a team-lead is not a valid handler.
        $member = $this->userWithRole('viriyastaff');
        $team->users()->attach($member->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $this->assertFalse($this->service()->isValidHandlerForProduct($member->id, $item->id, $org->id));

        // A user with no relationship to the team is not a valid handler.
        $outsider = $this->userWithRole('viriyastaff');
        $this->assertFalse($this->service()->isValidHandlerForProduct($outsider->id, $item->id, $org->id));
    }
}
