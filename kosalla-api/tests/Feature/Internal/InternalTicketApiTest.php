<?php

namespace Tests\Feature\Internal;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Notifications\TicketCreatedNotification;
use App\Services\Internal\InternalTargetMissing;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

class InternalTicketApiTest extends ApiTestCase
{
    private Organization $viriya;
    private TeamGroup $solDev;
    private TeamGroup $rnd;
    private User $reporter;
    private User $rndMember;
    private MasterProduct $sati;

    protected function setUp(): void
    {
        parent::setUp();
        $this->viriya = Organization::factory()->create();
        $this->solDev = TeamGroup::factory()->create(['name' => 'Sol&Dev', 'is_active' => true]);
        $this->rnd = TeamGroup::factory()->create(['name' => 'RND', 'is_active' => true, 'is_internal_target' => true]);
        $this->reporter = $this->staffIn($this->solDev);
        $this->rndMember = $this->staffIn($this->rnd);
        $this->sati = MasterProduct::factory()->create(['name' => 'SATI', 'is_internal_product' => true, 'is_active' => true]);
        MasterProduct::factory()->create(['name' => 'Oracle', 'is_internal_product' => false, 'is_active' => true]);
    }

    private function staffIn(?TeamGroup $team, array $attrs = []): User
    {
        $u = $this->userWithRole('viriyastaff', array_merge(['organization_id' => $this->viriya->id], $attrs));
        $team?->users()->attach($u->id, ['role' => 'engineer-staff', 'is_active' => true]);

        return $u;
    }

    private function payload(array $over = []): array
    {
        return array_merge([
            'master_product_id' => $this->sati->id,
            'subject'           => 'Ekspor Excel SATI gagal',
            'description_html'  => '<p>Langkah ...</p>',
            'priority'          => 'high',
        ], $over);
    }

    public function test_customer_ditolak_di_semua_endpoint(): void
    {
        $this->actingAsRole('custstaff', ['organization_id' => $this->viriya->id]);

        $this->getJson('/api/portal/internal-tickets/options')->assertForbidden();
        $this->getJson('/api/portal/internal-tickets')->assertForbidden();
        $this->postJson('/api/portal/internal-tickets', $this->payload())->assertForbidden();
    }

    public function test_opsi_berisi_tim_tujuan_dan_hanya_produk_internal(): void
    {
        Sanctum::actingAs($this->reporter);

        $this->getJson('/api/portal/internal-tickets/options')
            ->assertOk()
            ->assertJsonPath('target_team.name', 'RND')
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.name', 'SATI');
    }

    public function test_staf_membuat_tiket_internal(): void
    {
        Notification::fake();
        Sanctum::actingAs($this->reporter);

        $res = $this->postJson('/api/portal/internal-tickets', $this->payload())->assertCreated();

        $this->assertStringStartsWith('INT-', $res->json('ticket_number'));
        $t = Ticket::internal()->findOrFail($res->json('id'));
        $this->assertSame($this->rndMember->id, (int) $t->assigned_to);
    }

    public function test_email_tiket_baru_hanya_ke_pic_dan_pelapor(): void
    {
        Notification::fake();
        $ceo = $this->staffIn(null, ['is_ceo' => true]);
        $otherStaff = $this->staffIn(null);
        Sanctum::actingAs($this->reporter);

        $this->postJson('/api/portal/internal-tickets', $this->payload())->assertCreated();

        Notification::assertSentTo([$this->rndMember, $this->reporter], TicketCreatedNotification::class);
        Notification::assertNotSentTo([$ceo, $otherStaff], TicketCreatedNotification::class);
    }

    public function test_tim_tujuan_belum_diatur_422(): void
    {
        $this->rnd->update(['is_internal_target' => false]);
        Sanctum::actingAs($this->reporter);

        $this->postJson('/api/portal/internal-tickets', $this->payload())
            ->assertStatus(422)
            ->assertJsonPath('message', InternalTargetMissing::MESSAGE);
    }

    public function test_daftar_tab_saya_dan_divisi(): void
    {
        $mate = $this->staffIn($this->solDev);
        $stranger = $this->staffIn(TeamGroup::factory()->create(['is_active' => true]));
        $mine = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        $mates = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $mate->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        $other = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $stranger->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        Sanctum::actingAs($this->reporter);

        $ids = fn (string $scope) => collect($this->getJson("/api/portal/internal-tickets?scope={$scope}")->assertOk()->json('data'))->pluck('id')->all();

        $this->assertSame([$mine->id], $ids('mine'));
        $this->assertEqualsCanonicalizing([$mine->id, $mates->id], $ids('division'));
        $this->assertNotContains($other->id, $ids('division'));
    }

    public function test_anggota_tim_tujuan_melihat_semua_tiket_internal_di_tab_divisi(): void
    {
        $t = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        Sanctum::actingAs($this->rndMember);

        $ids = collect($this->getJson('/api/portal/internal-tickets?scope=division')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertContains($t->id, $ids);
    }

    public function test_tiket_internal_tidak_muncul_di_daftar_dan_angka_biasa(): void
    {
        // Staf yang timnya ter-attach ke organisasi Viriya.
        $support = TeamGroup::factory()->create(['is_active' => true]);
        $this->viriya->teamGroups()->attach($support->id);
        $staff = $this->staffIn($support);
        $t = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);

        Sanctum::actingAs($staff);
        $this->assertNotContains($t->id, collect($this->getJson('/api/portal/tickets')->assertOk()->json('data'))->pluck('id')->all());
        $this->assertNotContains($t->id, collect($this->getJson('/api/portal/my-tickets')->assertOk()->json('data'))->pluck('id')->all());
    }

    public function test_tiket_internal_yang_saya_pegang_muncul_di_tiket_saya_dengan_penanda(): void
    {
        $t = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'assigned_to' => $this->rndMember->id, 'status' => 'open', 'is_internal' => true]);
        Sanctum::actingAs($this->rndMember);

        $row = collect($this->getJson('/api/portal/my-tickets')->assertOk()->json('data'))->firstWhere('id', $t->id);
        $this->assertNotNull($row);
        $this->assertTrue($row['is_internal']);
    }

    public function test_scope_ditugaskan_ke_saya(): void
    {
        $mine = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'assigned_to' => $this->rndMember->id, 'is_internal' => true]);
        $other = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        Sanctum::actingAs($this->rndMember);

        $ids = collect($this->getJson('/api/portal/internal-tickets?scope=assigned')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertSame([$mine->id], $ids);
        $this->assertNotContains($other->id, $ids);
    }

    public function test_opsi_menandai_anggota_tim_tujuan(): void
    {
        Sanctum::actingAs($this->rndMember);
        $this->getJson('/api/portal/internal-tickets/options')->assertOk()->assertJsonPath('is_target_member', true);

        Sanctum::actingAs($this->reporter);
        $this->getJson('/api/portal/internal-tickets/options')->assertOk()->assertJsonPath('is_target_member', false);
    }

    public function test_detail_tiket_internal_menyebut_divisi_pelapor(): void
    {
        $t = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'assigned_to' => $this->rndMember->id, 'is_internal' => true]);
        Sanctum::actingAs($this->rndMember);

        $this->getJson("/api/portal/tickets/{$t->id}")->assertOk()->assertJsonPath('data.reporter_team', 'Sol&Dev');
    }

    public function test_daftar_membawa_divisi_aktif_pelapor(): void
    {
        $qa = TeamGroup::factory()->create(['name' => 'QA', 'is_active' => true]);
        $qa->users()->attach($this->reporter->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $nonaktif = TeamGroup::factory()->create(['name' => 'Lama', 'is_active' => true]);
        $nonaktif->users()->attach($this->reporter->id, ['role' => 'engineer-staff', 'is_active' => false]);
        $loner = $this->staffIn(null);
        $a = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $this->reporter->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        $b = Ticket::factory()->create(['organization_id' => $this->viriya->id, 'created_by' => $loner->id, 'team_group_id' => $this->rnd->id, 'is_internal' => true]);
        Sanctum::actingAs($this->rndMember);

        $rows = collect($this->getJson('/api/portal/internal-tickets?scope=division')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame('QA, Sol&Dev', $rows[$a->id]['reporter_team']);
        $this->assertNull($rows[$b->id]['reporter_team']);
    }
}
