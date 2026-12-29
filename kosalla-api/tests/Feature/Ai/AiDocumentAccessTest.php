<?php

namespace Tests\Feature\Ai;

use App\Models\AiDocument;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use App\Services\Ai\AiDocumentAccess;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

/** G4 tahap 2 Task 2: siapa melihat & mengelola dokumen AI (§4.6, Ruling R1). */
class AiDocumentAccessTest extends ApiTestCase
{
    private AiDocumentAccess $access;
    private TeamGroup $teamX;
    private TeamGroup $teamY;
    private MasterProduct $productX;
    private MasterProduct $productY;
    private Organization $orgX;
    private Organization $orgOther;

    protected function setUp(): void
    {
        parent::setUp();
        $this->access = app(AiDocumentAccess::class);
        $this->teamX = TeamGroup::factory()->create(['name' => 'Tim X']);
        $this->teamY = TeamGroup::factory()->create(['name' => 'Tim Y']);
        $this->productX = MasterProduct::factory()->create(['name' => 'Produk X', 'team_group_id' => $this->teamX->id]);
        $this->productY = MasterProduct::factory()->create(['name' => 'Produk Y', 'team_group_id' => $this->teamY->id]);
        $this->orgX = Organization::factory()->create(['name' => 'Org X']);
        $this->orgOther = Organization::factory()->create(['name' => 'Org Lain']);
        DB::table('organization_team_groups')->insert([
            'organization_id' => $this->orgX->id, 'team_group_id' => $this->teamX->id,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function member(TeamGroup $team, string $role, bool $active = true): User
    {
        $user = $this->userWithRole('viriyastaff');
        $user->teamGroups()->attach($team->id, ['role' => $role, 'is_active' => $active]);

        return $user;
    }

    private function doc(MasterProduct $product, ?Organization $org = null): AiDocument
    {
        return AiDocument::create([
            'master_product_id' => $product->id,
            'organization_id' => $org?->id,
            'original_name' => 'a.pdf', 'mime' => 'application/pdf', 'size' => 1, 'path' => 'x',
        ]);
    }

    private function visibleIds(User $user): array
    {
        return $this->access->visibleQuery($user)->pluck('id')->sort()->values()->all();
    }

    public function test_superadmin_sees_and_manages_everything(): void
    {
        $admin = $this->userWithRole('superadmin');
        $a = $this->doc($this->productX);
        $b = $this->doc($this->productY, $this->orgOther);

        $this->assertTrue($this->access->isManager($admin));
        $this->assertTrue($this->access->canManage($admin, $this->productY->id, $this->orgOther->id));
        $this->assertContains($a->id, $this->visibleIds($admin));
        $this->assertContains($b->id, $this->visibleIds($admin));
    }

    public function test_team_lead_manages_own_team_product_but_not_other_team(): void
    {
        $lead = $this->member($this->teamX, 'team-lead');

        $this->assertTrue($this->access->isManager($lead));
        $this->assertTrue($this->access->canManage($lead, $this->productX->id, null));
        $this->assertFalse($this->access->canManage($lead, $this->productY->id, null));
    }

    public function test_engineer_manager_role_also_counts_as_manager(): void
    {
        $manager = $this->member($this->teamX, 'engineer-manager');

        $this->assertTrue($this->access->isManager($manager));
        $this->assertTrue($this->access->canManage($manager, $this->productX->id, null));
    }

    public function test_lead_cannot_attach_organization_outside_team(): void
    {
        $lead = $this->member($this->teamX, 'team-lead');

        $this->assertFalse($this->access->canManage($lead, $this->productX->id, $this->orgOther->id));
        $this->assertTrue($this->access->canManage($lead, $this->productX->id, $this->orgX->id));
    }

    public function test_engineer_sees_team_documents_but_cannot_manage(): void
    {
        $engineer = $this->member($this->teamX, 'engineer-staff');
        $own = $this->doc($this->productX);
        $ownOrg = $this->doc($this->productY, $this->orgX);
        $other = $this->doc($this->productY);

        $this->assertSame([$own->id, $ownOrg->id], $this->visibleIds($engineer));
        $this->assertNotContains($other->id, $this->visibleIds($engineer));
        $this->assertFalse($this->access->isManager($engineer));
        $this->assertFalse($this->access->canManage($engineer, $this->productX->id, null));
    }

    public function test_inactive_membership_or_inactive_team_grants_nothing(): void
    {
        $inactiveMember = $this->member($this->teamX, 'team-lead', false);
        $this->doc($this->productX);

        $this->assertFalse($this->access->isManager($inactiveMember));
        $this->assertSame([], $this->visibleIds($inactiveMember));

        $lead = $this->member($this->teamY, 'team-lead');
        $this->teamY->update(['is_active' => false]);

        $this->assertFalse($this->access->isManager($lead));
        $this->assertFalse($this->access->canManage($lead, $this->productY->id, null));
        $this->assertSame([], $this->visibleIds($lead));
    }

    public function test_customer_sees_nothing(): void
    {
        $customer = $this->userWithRole('custstaff', ['organization_id' => $this->orgX->id]);
        $this->doc($this->productX, $this->orgX);

        $this->assertSame([], $this->visibleIds($customer));
        $this->assertFalse($this->access->isManager($customer));
        $this->assertFalse($this->access->canManage($customer, $this->productX->id, $this->orgX->id));
    }

    public function test_manage_options_lists_only_managed_products_and_orgs(): void
    {
        $lead = $this->member($this->teamX, 'team-lead');

        $options = $this->access->manageOptions($lead);

        $this->assertSame([['id' => $this->productX->id, 'name' => 'Produk X']], $options['products']);
        $this->assertSame([['id' => $this->orgX->id, 'name' => 'Org X']], $options['organizations']);

        $engineer = $this->member($this->teamX, 'engineer-staff');
        $this->assertSame(['products' => [], 'organizations' => []], $this->access->manageOptions($engineer));
    }
}
