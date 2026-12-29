<?php

namespace Tests\Feature\Internal;

use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Notifications\TicketChatNotification;
use App\Services\Internal\InternalTicketService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Endpoint {ticket} bersama bekerja untuk tiket internal, customer ditolak. */
class InternalSharedEndpointsTest extends ApiTestCase
{
    private Organization $viriya;
    private TeamGroup $rnd;
    private User $reporter;
    private User $lead;
    private User $rafi;
    private User $nadia;
    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->viriya = Organization::factory()->create();
        $solDev = TeamGroup::factory()->create(['is_active' => true]);
        $this->rnd = TeamGroup::factory()->create(['is_active' => true, 'is_internal_target' => true]);
        $this->reporter = $this->member($solDev, 'engineer-staff');
        $this->lead = $this->member($this->rnd, 'team-lead');
        $this->rafi = $this->member($this->rnd, 'engineer-staff');
        $this->nadia = $this->member($this->rnd, 'engineer-staff');
        $sati = MasterProduct::factory()->create(['is_internal_product' => true, 'is_active' => true]);

        $this->ticket = app(InternalTicketService::class)->create($this->reporter, [
            'master_product_id' => $sati->id, 'subject' => 'Bug SATI', 'description_html' => '<p>x</p>', 'priority' => 'normal',
        ]);
    }

    private function member(TeamGroup $team, string $role): User
    {
        $u = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id]);
        $team->users()->attach($u->id, ['role' => $role, 'is_active' => true]);

        return $u;
    }

    public function test_pic_dapat_lonceng_saat_tiket_internal_masuk(): void
    {
        $pic = User::find($this->ticket->assigned_to);
        $this->assertNotNull($pic);
        $this->assertGreaterThan(0, $pic->fresh()->notifications()->count());
    }

    public function test_anggota_tim_tujuan_membuka_detail_dan_riwayat(): void
    {
        Sanctum::actingAs($this->nadia);
        $this->getJson("/api/portal/tickets/{$this->ticket->id}")->assertOk();
        $this->getJson("/api/portal/tickets/{$this->ticket->id}/history")->assertOk();
    }

    public function test_balasan_rnd_ke_pelapor_bukan_ke_semua_staf(): void
    {
        Notification::fake();
        $ceo = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id, 'is_ceo' => true]);
        $bystander = $this->userWithRole('viriyastaff', ['organization_id' => $this->viriya->id]);
        Sanctum::actingAs(User::find($this->ticket->assigned_to));

        $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => 'Sudah direproduksi'])->assertSuccessful();

        Notification::assertSentTo($this->reporter, TicketChatNotification::class);
        Notification::assertNotSentTo([$ceo, $bystander], TicketChatNotification::class);
    }

    public function test_anggota_tim_tujuan_mengunggah_lampiran(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Sanctum::actingAs($this->nadia);

        $this->post("/api/tickets/{$this->ticket->id}/attachments", [
            'files' => [UploadedFile::fake()->create('log.txt', 3, 'text/plain')],
        ], ['Accept' => 'application/json'])->assertSuccessful();
        $this->assertSame(1, $this->ticket->attachments()->count());
    }

    public function test_lead_tim_tujuan_ganti_pic_dan_menutup(): void
    {
        Sanctum::actingAs($this->lead);
        $to = (int) $this->ticket->assigned_to === $this->rafi->id ? $this->nadia : $this->rafi;

        $this->patchJson("/api/portal/tickets/{$this->ticket->id}/pic", ['user_id' => $to->id, 'reason' => 'Beban kerja'])->assertOk();
        $this->assertSame($to->id, (int) Ticket::internal()->find($this->ticket->id)->assigned_to);

        $this->patchJson("/api/tickets/{$this->ticket->id}/close")->assertOk();
        $this->assertNotNull(Ticket::internal()->find($this->ticket->id)->closed_at);
    }

    public function test_lead_mengalihkan_tiket_internal_anggota(): void
    {
        $holder = User::find($this->ticket->assigned_to);
        $to = $holder->id === $this->rafi->id ? $this->nadia : $this->rafi;
        Sanctum::actingAs($this->lead);

        $rows = $this->getJson("/api/portal/teams/{$this->rnd->id}/members/{$holder->id}/tickets")->assertOk()->json('data');
        $this->assertContains($this->ticket->id, collect($rows)->pluck('id')->all());

        $this->postJson("/api/portal/teams/{$this->rnd->id}/members/{$holder->id}/reassign", [
            'ticket_ids' => [$this->ticket->id], 'mode' => 'one', 'to_user_id' => $to->id, 'reason' => 'Cuti',
        ])->assertOk();
        $this->assertSame($to->id, (int) Ticket::internal()->find($this->ticket->id)->assigned_to);
    }

    public function test_pic_tiket_internal_tidak_bisa_dinonaktifkan_sebelum_dialihkan(): void
    {
        $this->actingAsRole('superadmin');
        $holder = User::find($this->ticket->assigned_to);

        $this->postJson("/api/admin/users/{$holder->id}/deactivate", ['reason' => 'Resign'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Masih memegang 1 tiket aktif. Alihkan dulu lewat Ketersediaan PIC.');
    }

    public function test_pdf_tiket_internal_ditolak_untuk_staf_di_luar_akses(): void
    {
        $support = TeamGroup::factory()->create(['is_active' => true]);
        $this->viriya->teamGroups()->attach($support->id);
        Sanctum::actingAs($this->member($support, 'engineer-staff'));

        $this->get("/api/tickets/{$this->ticket->id}/pdf", ['Accept' => 'application/json'])->assertForbidden();
    }

    public function test_customer_ditolak_di_endpoint_bersama(): void
    {
        $this->actingAsRole('custstaff', ['organization_id' => $this->viriya->id]);
        $id = $this->ticket->id;

        $this->getJson("/api/portal/tickets/{$id}")->assertForbidden();
        $this->getJson("/api/portal/tickets/{$id}/history")->assertForbidden();
        $this->getJson("/api/tickets/{$id}/comments")->assertForbidden();
        $this->postJson("/api/tickets/{$id}/comments", ['body' => 'x'])->assertForbidden();
        $this->getJson("/api/tickets/{$id}/attachments")->assertForbidden();
        $this->patchJson("/api/tickets/{$id}/close")->assertForbidden();
    }

    /** Tiket internal hanya punya satu tim tujuan: tidak bisa dilempar siapa pun, termasuk superadmin. */
    public function test_tiket_internal_tidak_bisa_dilempar(): void
    {
        $other = TeamGroup::factory()->create(['is_active' => true]);
        $this->member($other, 'team-lead');
        $this->viriya->teamGroups()->attach($other->id);

        foreach ([$this->lead, $this->userWithRole('superadmin')] as $user) {
            Sanctum::actingAs($user);
            $this->getJson("/api/portal/tickets/{$this->ticket->id}")->assertOk()->assertJsonPath('data.can_transfer', false);
            $this->getJson("/api/portal/transfer-targets/{$this->ticket->id}")->assertForbidden();
            $this->patchJson("/api/portal/tickets/{$this->ticket->id}/transfer", ['to_team_group_id' => $other->id, 'note' => 'x'])->assertForbidden();
        }
        $this->assertSame($this->rnd->id, (int) Ticket::internal()->find($this->ticket->id)->team_group_id);
    }
}
