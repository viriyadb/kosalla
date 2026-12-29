<?php

namespace Tests\Feature\Internal;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Internal\InternalTargetMissing;
use App\Services\Internal\InternalTicketService;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use Tests\Feature\ApiTestCase;

class InternalTicketServiceTest extends ApiTestCase
{
    private InternalTicketService $service;
    private Organization $viriya;
    private User $reporter;
    private MasterProduct $sati;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-17 09:00:00'));
        $this->service = app(InternalTicketService::class);
        $this->viriya = Organization::factory()->create();
        $this->reporter = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id]);
        $this->sati = MasterProduct::factory()->create(['name' => 'SATI', 'is_internal_product' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function rnd(bool $withMember = true): array
    {
        $team = TeamGroup::factory()->create(['name' => 'RND', 'is_internal_target' => true, 'is_active' => true]);
        $member = null;
        if ($withMember) {
            $member = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id]);
            $team->users()->attach($member->id, ['role' => 'engineer-staff', 'is_active' => true]);
        }

        return [$team, $member];
    }

    private function data(array $over = []): array
    {
        return array_merge([
            'master_product_id' => $this->sati->id,
            'subject'           => 'Ekspor Excel SATI gagal',
            'description_html'  => '<p>Langkah ...</p>',
            'priority'          => 'high',
        ], $over);
    }

    public function test_nomor_internal_urut_per_hari(): void
    {
        $this->rnd();
        $a = $this->service->create($this->reporter, $this->data());
        $b = $this->service->create($this->reporter, $this->data());

        $this->assertSame('INT-20261217-0001', $a->ticket_number);
        $this->assertSame('INT-20261217-0002', $b->ticket_number);
        $this->assertTrue($a->is_internal);
        $this->assertSame($this->viriya->id, (int) $a->organization_id);
        $this->assertSame($this->sati->id, (int) $a->master_product_id);
        $this->assertSame('open', $a->status);
    }

    public function test_pic_otomatis_dari_tim_tujuan(): void
    {
        [$team, $member] = $this->rnd();
        $t = $this->service->create($this->reporter, $this->data());

        $this->assertSame($team->id, (int) $t->team_group_id);
        $this->assertSame($member->id, (int) $t->assigned_to);
    }

    public function test_tim_tujuan_tanpa_anggota_tiket_tetap_dibuat_menunggu_pic(): void
    {
        $this->rnd(false);
        $t = $this->service->create($this->reporter, $this->data());

        $this->assertNull($t->assigned_to);
        $this->assertNotNull($t->assignment_waiting_since);
        $this->assertSame(1, Ticket::internal()->whereKey($t->id)->count());
    }

    public function test_penyapu_menugaskan_tiket_internal_yang_menunggu_pic(): void
    {
        [$team] = $this->rnd(false);
        $t = $this->service->create($this->reporter, $this->data());
        $this->assertNull($t->assigned_to);

        $member = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id]);
        $team->users()->attach($member->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $this->assertSame($member->id, (int) Ticket::internal()->find($t->id)->assigned_to);
    }

    public function test_tim_tujuan_belum_diatur(): void
    {
        $this->expectException(InternalTargetMissing::class);
        $this->service->create($this->reporter, $this->data());
    }

    public function test_produk_bukan_produk_internal_ditolak(): void
    {
        $this->rnd();
        $other = MasterProduct::factory()->create(['is_internal_product' => false]);

        try {
            $this->service->create($this->reporter, $this->data(['master_product_id' => $other->id]));
            $this->fail('Seharusnya ValidationException');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('master_product_id', $e->errors());
        }
    }
}
