<?php

namespace Tests\Feature\Penugasan;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Models\UserUnavailability;
use App\Services\Ai\AiDocumentAccess;
use App\Services\Internal\InternalTicketService;
use App\Services\NotificationRecipientService;
use App\Services\TicketAccessService;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * CEO yang juga anggota tim: engineer-staff di DBA dan Programmer, Team Lead di
 * RND. Tanda CEO membuatnya tidak pernah dipilih jadi PIC otomatis, sedangkan
 * hak Team Lead di RND tetap berlaku.
 */
class CeoTeamLeadTest extends ApiTestCase
{
    private Organization $viriya;
    private TeamGroup $rnd;
    private TeamGroup $dba;
    private User $ceo;
    private User $rafi;
    private User $dina;
    private MasterProduct $sati;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        TeamGroup::query()->update(['is_internal_target' => false]);
        $this->viriya = Organization::factory()->create();
        $this->dba = TeamGroup::factory()->create(['is_active' => true]);
        $programmer = TeamGroup::factory()->create(['is_active' => true]);
        $this->rnd = TeamGroup::factory()->create(['is_active' => true, 'is_internal_target' => true]);

        $this->ceo = $this->staff(['is_ceo' => true]);
        $this->join($this->dba, $this->ceo, 'engineer-staff');
        $this->join($programmer, $this->ceo, 'engineer-staff');
        $this->join($this->rnd, $this->ceo, 'team-lead');

        $this->rafi = $this->staff();
        $this->join($this->rnd, $this->rafi, 'engineer-staff');
        $this->dina = $this->staff();
        $this->join($this->dba, $this->dina, 'engineer-staff');
        $this->sati = MasterProduct::factory()->create(['is_internal_product' => true, 'is_active' => true]);
    }

    private function staff(array $extra = []): User
    {
        return $this->userWithRole('viriyastaff', $extra + ['organization_id' => $this->viriya->id]);
    }

    private function join(TeamGroup $team, User $user, string $role): void
    {
        $team->users()->attach($user->id, ['role' => $role, 'is_active' => true]);
    }

    private function away(User $user): void
    {
        UserUnavailability::create([
            'user_id' => $user->id, 'until_date' => now()->addDays(3)->toDateString(),
            'reason' => 'Cuti', 'created_by' => $this->ceo->id,
        ]);
    }

    private function report(): Ticket
    {
        return app(InternalTicketService::class)->create($this->dina, [
            'master_product_id' => $this->sati->id, 'subject' => 'Bug SATI',
            'description_html' => '<p>x</p>', 'priority' => 'normal',
        ])->fresh();
    }

    public function test_tiket_internal_jatuh_ke_engineer_bukan_ke_ceo(): void
    {
        $this->assertSame($this->rafi->id, (int) $this->report()->assigned_to);
    }

    public function test_semua_engineer_cuti_tiket_menunggu_dan_ceo_diberi_tahu(): void
    {
        $this->away($this->rafi);
        $ticket = $this->report();

        $this->assertNull($ticket->assigned_to);
        $this->assertSame(
            [$this->ceo->id],
            app(NotificationRecipientService::class)->internalRecipients($ticket)->pluck('id')->all(),
        );
    }

    public function test_tanpa_tanda_ceo_team_lead_itu_bisa_terpilih_jadi_pic(): void
    {
        $this->ceo->forceFill(['is_ceo' => false])->save();
        $this->away($this->rafi);

        $this->assertSame($this->ceo->id, (int) $this->report()->assigned_to);
    }

    public function test_ceo_bisa_ganti_pic_dan_menutup_tiket_rnd(): void
    {
        $nadia = $this->staff();
        $this->join($this->rnd, $nadia, 'engineer-staff');
        $ticket = $this->report();
        $lain = (int) $ticket->assigned_to === (int) $this->rafi->id ? $nadia : $this->rafi;
        Sanctum::actingAs($this->ceo);

        $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();
        $this->assertTrue(app(\App\Services\Assignment\TicketAssignmentService::class)->canChangePic($this->ceo, $ticket));
        app(\App\Services\Assignment\TicketAssignmentService::class)->changePic($ticket, $this->ceo, $lain->id, 'Beban terlalu banyak', null);
        $this->assertSame($lain->id, (int) $ticket->fresh()->assigned_to);
        $this->assertTrue(app(\App\Services\Assignment\TicketAssignmentService::class)->canClose($this->ceo, $ticket->fresh()));
    }

    public function test_ceo_melihat_tiket_internal_rnd_dan_mengatur_ketersediaan_rnd_saja(): void
    {
        $this->assertTrue(app(TicketAccessService::class)->canView($this->ceo, $this->report()));
        Sanctum::actingAs($this->ceo);

        $teams = $this->getJson('/api/portal/availability')->assertOk()->json('data');
        $this->assertSame([$this->rnd->id], array_column($teams, 'id'));
    }

    public function test_upload_dokumen_ai_hanya_untuk_produk_rnd(): void
    {
        $access = app(AiDocumentAccess::class);
        $this->assertTrue($access->isManager($this->ceo));
        $this->assertSame([$this->rnd->id], $access->managedTeamIds($this->ceo));
        $this->assertFalse($access->isManager($this->dina));
    }
}
