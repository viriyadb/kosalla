<?php

namespace Tests\Feature\Internal;

use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Services\TicketAccessService;
use Tests\Feature\ApiTestCase;

/**
 * Siapa boleh membuka tiket internal: superadmin, pelapor, rekan satu divisi
 * pelapor, dan anggota tim tujuan. Staf lain (walau timnya ter-attach ke
 * organisasi Viriya), CEO, dan customer tidak.
 */
class InternalAccessTest extends ApiTestCase
{
    private TicketAccessService $access;
    private Organization $viriya;
    private TeamGroup $solDev;
    private TeamGroup $rnd;
    private TeamGroup $support;
    private User $reporter;
    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->access = app(TicketAccessService::class);
        $this->viriya = Organization::factory()->create();
        $this->solDev = TeamGroup::factory()->create(['name' => 'Sol&Dev']);
        $this->rnd = TeamGroup::factory()->create(['name' => 'RND', 'is_internal_target' => true]);
        $this->support = TeamGroup::factory()->create(['name' => 'Support']);
        // Tim support ter-attach ke organisasi Viriya: tetap tidak boleh melihat tiket internal.
        $this->viriya->teamGroups()->attach($this->support->id);

        $this->reporter = $this->staffIn($this->solDev);
        $this->ticket = Ticket::factory()->create([
            'organization_id' => $this->viriya->id,
            'created_by'      => $this->reporter->id,
            'team_group_id'   => $this->rnd->id,
            'is_internal'     => true,
        ]);
    }

    private function staffIn(?TeamGroup $team, array $attrs = []): User
    {
        $user = $this->userWithRole('viriyastaff', array_merge(['organization_id' => $this->viriya->id], $attrs));
        $team?->users()->attach($user->id, ['role' => 'engineer-staff', 'is_active' => true]);

        return $user;
    }

    public function test_superadmin_boleh(): void
    {
        $this->assertTrue($this->access->canView($this->userWithRole('superadmin'), $this->ticket));
    }

    public function test_pelapor_boleh(): void
    {
        $this->assertTrue($this->access->canView($this->reporter, $this->ticket));
    }

    public function test_rekan_satu_divisi_pelapor_boleh(): void
    {
        $this->assertTrue($this->access->canView($this->staffIn($this->solDev), $this->ticket));
    }

    public function test_anggota_tim_tujuan_boleh(): void
    {
        $this->assertTrue($this->access->canView($this->staffIn($this->rnd), $this->ticket));
    }

    public function test_staf_tim_lain_yang_ter_attach_ke_org_viriya_tidak_boleh(): void
    {
        $this->assertFalse($this->access->canView($this->staffIn($this->support), $this->ticket));
    }

    public function test_ceo_tidak_boleh(): void
    {
        $this->assertFalse($this->access->canView($this->staffIn(null, ['is_ceo' => true]), $this->ticket));
    }

    public function test_customer_tidak_boleh_walau_satu_organisasi(): void
    {
        $customer = $this->userWithRole('custstaff', ['organization_id' => $this->viriya->id]);
        $this->assertFalse($this->access->canView($customer, $this->ticket));
    }
}
