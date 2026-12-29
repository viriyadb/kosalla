<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** SLA dua arah (fitur 18 fase 2). Default: Viriya 4 jam kerja, customer 3 hari kerja. */
class SlaTwoWayTest extends ApiTestCase
{
    use PenugasanFixtures;

    private User $admin;
    private User $ceo;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        // Selasa 1 Des 2026 10.40 WIB.
        // UTC: test-now ber-zona WIB membuat Laravel membaca kolom tanggal sebagai WIB.
        Carbon::setTestNow(Carbon::parse('2026-12-01 10:40', 'Asia/Jakarta')->utc());
        $viriya = Organization::factory()->create(['name' => 'Viriya']);
        $this->admin = $this->userWithRole('superadmin', ['organization_id' => $viriya->id]);
        $this->ceo = $this->userWithRole('viriyastaff', ['organization_id' => $viriya->id, 'is_ceo' => true]);
        $this->staff = $this->userWithRole('viriyastaff', ['organization_id' => $viriya->id]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Waktu WIB → UTC (zona aplikasi), supaya tersimpan apa adanya di DB. */
    private function wib(string $s): Carbon
    {
        return Carbon::parse($s, 'Asia/Jakarta')->utc();
    }

    /** Tiket + pesan publik [waktu WIB, 'c'|'s'|'h' (staf, masih dikerjakan)|'i' (internal)]. */
    private function ticket(Organization $org, string $created, array $msgs, ?string $closed = null): Ticket
    {
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $t = Ticket::factory()->create([
            'organization_id' => $org->id, 'created_by' => $cust->id,
            'status' => $closed ? 'closed' : 'open', 'closed_at' => $closed ? $this->wib($closed) : null,
        ]);
        $t->forceFill(['created_at' => $this->wib($created)])->save();
        foreach ($msgs as [$at, $kind]) {
            $c = TicketComment::create([
                'ticket_id' => $t->id, 'user_id' => $kind === 'c' ? $cust->id : $this->staff->id, 'body' => 'x',
                'is_internal' => $kind === 'i', 'sla_hold' => $kind === 'h',
            ]);
            $c->forceFill(['created_at' => $this->wib($at)])->save();
        }

        return $t;
    }

    public function test_settings_default_and_only_superadmin_may_change_them(): void
    {
        Sanctum::actingAs($this->ceo);
        $this->getJson('/api/portal/sla/settings')->assertOk()
            ->assertJsonPath('data.viriya_value', 4)->assertJsonPath('data.viriya_unit', 'jam')
            ->assertJsonPath('data.customer_value', 3)->assertJsonPath('data.customer_unit', 'hari')
            ->assertJsonPath('data.business_hours', true)
            ->assertJsonPath('data.can_edit', false);
        $this->putJson('/api/portal/sla/settings', ['viriya_value' => 2])->assertForbidden();

        Sanctum::actingAs($this->staff);
        $this->getJson('/api/portal/sla/settings')->assertForbidden();

        Sanctum::actingAs($this->admin);
        $this->putJson('/api/portal/sla/settings', ['viriya_value' => 2, 'viriya_unit' => 'jam', 'customer_value' => 1, 'customer_unit' => 'hari', 'business_hours' => false])
            ->assertOk()->assertJsonPath('data.viriya_value', 2)->assertJsonPath('data.can_edit', true);
        $this->assertSame(1, SlaSetting::count());
        $this->assertSame(24 * 60, SlaSetting::current()->targetMinutes('customer'));

        $this->putJson('/api/portal/sla/settings', ['viriya_value' => 0, 'viriya_unit' => 'menit', 'customer_value' => 1, 'customer_unit' => 'hari', 'business_hours' => true])
            ->assertStatus(422)->assertJsonValidationErrors(['viriya_value', 'viriya_unit']);
        $this->putJson('/api/portal/sla/settings', ['viriya_unit' => 'jam', 'customer_value' => 'x', 'customer_unit' => 'hari', 'business_hours' => true])
            ->assertStatus(422)
            ->assertJsonPath('errors.viriya_value.0', 'Target Viriya wajib diisi.')
            ->assertJsonPath('errors.customer_value.0', 'Target customer harus berupa angka bulat.');
    }

    public function test_admin_sets_work_days_hours_and_holidays(): void
    {
        Sanctum::actingAs($this->admin);
        $this->getJson('/api/portal/sla/settings')->assertOk()
            ->assertJsonPath('data.work_days', [1, 2, 3, 4, 5])
            ->assertJsonPath('data.work_start', '08:00')
            ->assertJsonPath('data.work_end', '17:00')
            ->assertJsonPath('data.holidays', [])
            ->assertJsonPath('data.work_hours_label', 'Senin–Jumat 08.00–17.00');

        $base = ['viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 1, 'customer_unit' => 'hari', 'business_hours' => true];
        $this->putJson('/api/portal/sla/settings', $base + [
            'work_days' => [6, 1, 2, 3, 4, 5], 'work_start' => '08:30', 'work_end' => '16:30',
            'holidays' => ['2026-12-25', '2026-12-24', '2026-12-25'],
        ])->assertOk()
            ->assertJsonPath('data.work_days', [1, 2, 3, 4, 5, 6])
            ->assertJsonPath('data.holidays', ['2026-12-24', '2026-12-25'])
            ->assertJsonPath('data.work_hours_label', 'Senin–Sabtu 08.30–16.30');
        $this->assertSame(8 * 60, SlaSetting::current()->targetMinutes('customer'));

        $this->putJson('/api/portal/sla/settings', $base + ['work_days' => [], 'work_start' => '17:00', 'work_end' => '08:00', 'holidays' => ['besok']])
            ->assertStatus(422)
            ->assertJsonPath('errors.work_days.0', 'Pilih minimal satu hari kerja.')
            ->assertJsonPath('errors.work_end.0', 'Jam selesai harus setelah jam mulai.')
            ->assertJsonFragment(['holidays.0' => ['Tanggal libur tidak valid.']]);
    }

    // --- B4 (revisi pasca-E2E): balasan selain PIC / Team Lead = "Masih kami kerjakan" ---

    /** Tiket ber-PIC Sari di Divisi Database (TL Dina) + divisi lain (TL Budi), proyek ber-PM Rina. */
    private function b4Scene(): array
    {
        [$org] = $this->orgWithContract();
        $db = $this->division($org);
        $app = $this->division($org, 'Divisi Aplikasi');
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari']);
        $dina = $this->member($db, 'team-lead', ['name' => 'Dina']);
        $other = $this->member($db, 'engineer-staff', ['name' => 'Andi']);
        $budi = $this->member($app, 'team-lead', ['name' => 'Budi']);
        $rina = $this->userWithRole('viriyastaff', ['name' => 'Rina']);
        $project = \App\Models\Project::create(['organization_id' => $org->id, 'name' => 'Migrasi', 'pm_user_id' => $rina->id, 'is_active' => true]);
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $t = Ticket::factory()->create([
            'organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open',
            'team_group_id' => $db->id, 'assigned_to' => $sari->id, 'project_id' => $project->id,
        ]);

        return compact('org', 'db', 'sari', 'dina', 'other', 'budi', 'rina', 't');
    }

    private function reply(User $as, Ticket $t, array $extra = [])
    {
        Sanctum::actingAs($as);

        return $this->postJson("/api/tickets/{$t->id}/comments", ['body' => 'Sedang kami tangani.'] + $extra);
    }

    public function test_ceo_reply_is_saved_as_still_working(): void
    {
        $s = $this->b4Scene();

        $this->reply($this->ceo, $s['t'])->assertCreated()->assertJsonPath('sla_hold', true);

        $turns = app(\App\Services\Sla\SlaReportService::class)->ticketTurns($s['t']->fresh());
        $this->assertSame('work', end($turns)['side']);
    }

    public function test_pm_other_staff_and_superadmin_are_forced_too(): void
    {
        $s = $this->b4Scene();

        foreach ([$s['rina'], $s['other'], $this->admin] as $u) {
            $this->reply($u, $s['t'])->assertCreated()->assertJsonPath('sla_hold', true);
        }
    }

    public function test_pic_and_active_team_lead_reply_normally(): void
    {
        $s = $this->b4Scene();

        $this->reply($s['sari'], $s['t'])->assertCreated()->assertJsonPath('sla_hold', false);
        $this->reply($s['dina'], $s['t'])->assertCreated()->assertJsonPath('sla_hold', false);
        // PIC tetap boleh memilih "Masih kami kerjakan" sendiri.
        $this->reply($s['sari'], $s['t'], ['sla_hold' => true])->assertCreated()->assertJsonPath('sla_hold', true);
    }

    public function test_lead_of_another_division_or_inactive_lead_is_forced(): void
    {
        $s = $this->b4Scene();
        $this->reply($s['budi'], $s['t'])->assertCreated()->assertJsonPath('sla_hold', true);

        \Illuminate\Support\Facades\DB::table('team_group_user')
            ->where('team_group_id', $s['db']->id)->where('user_id', $s['dina']->id)
            ->update(['is_active' => false]);
        $this->assertTrue(app(\App\Services\Assignment\TicketAssignmentService::class)->replyCountsAsHold($s['dina'], $s['t']->fresh()));
    }

    public function test_ticket_without_pic_is_not_forced(): void
    {
        $s = $this->b4Scene();
        $s['t']->forceFill(['assigned_to' => null])->save();

        $this->reply($this->ceo, $s['t'])->assertCreated()->assertJsonPath('sla_hold', false);
    }

    public function test_internal_note_never_holds(): void
    {
        $s = $this->b4Scene();

        $this->reply($this->ceo, $s['t'], ['is_internal' => true])->assertCreated()->assertJsonPath('sla_hold', false);
    }

    public function test_detail_exposes_reply_counts_as_hold(): void
    {
        $s = $this->b4Scene();

        Sanctum::actingAs($this->ceo);
        $this->getJson("/api/portal/tickets/{$s['t']->id}")->assertOk()->assertJsonPath('data.reply_counts_as_hold', true);
        Sanctum::actingAs($s['sari']);
        $this->getJson("/api/portal/tickets/{$s['t']->id}")->assertOk()->assertJsonPath('data.reply_counts_as_hold', false);
    }

    public function test_staff_may_mark_a_public_reply_as_still_working(): void
    {
        [$org] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db, 'engineer-staff', ['organization_id' => $org->id]);
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $t = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open']);

        Sanctum::actingAs($sari);
        $this->postJson("/api/tickets/{$t->id}/comments", ['body' => 'Kami cek dulu.', 'sla_hold' => true])->assertCreated()->assertJsonPath('sla_hold', true);
        $this->postJson("/api/tickets/{$t->id}/comments", ['body' => 'Catatan', 'is_internal' => true, 'sla_hold' => true])->assertCreated()->assertJsonPath('sla_hold', false);

        Sanctum::actingAs($cust);
        $this->postJson("/api/tickets/{$t->id}/comments", ['body' => 'Halo', 'sla_hold' => true])->assertCreated()->assertJsonPath('sla_hold', false);
    }

    public function test_assessment_per_organisation_for_superadmin_and_ceo(): void
    {
        $arta = Organization::factory()->create(['name' => 'PT Arta Finance']);
        $sinar = Organization::factory()->create(['name' => 'PT Sinar Logistik']);
        // Contoh mockup: V 15m ok, kerja, C 322m ok, V 3m ok, C 2680m telat, V berjalan 55m (belum dinilai).
        $this->ticket($sinar, '2026-11-23 09:10', [
            ['2026-11-23 09:25', 'h'], ['2026-11-23 11:00', 'i'], ['2026-11-23 13:40', 's'],
            ['2026-11-24 10:02', 'c'], ['2026-11-24 10:05', 's'], ['2026-12-01 09:45', 'c'],
        ]);
        // V 700 menit kerja, telat (masih berjalan).
        $this->ticket($arta, '2026-11-30 08:00', []);
        // Di luar 30 hari: tidak dihitung.
        $this->ticket($arta, '2026-10-01 08:00', [['2026-10-01 09:00', 's']], '2026-10-02 09:00');

        Organization::factory()->create(['name' => 'PT Tanpa Tiket', 'is_active' => true]);
        Organization::factory()->create(['name' => 'PT Sudah Tutup', 'is_active' => false]);

        Sanctum::actingAs($this->ceo);
        $rows = collect($this->getJson('/api/portal/sla/assessment')->assertOk()->json('data'))->keyBy('organization');

        $pick = fn (array $side) => array_intersect_key($side, array_flip(['turns', 'on_time', 'pct', 'avg_minutes']));
        // Giliran Viriya yang dinilai: 15 dan 3 menit (giliran berjalan 55 menit belum dinilai).
        $this->assertSame(['turns' => 2, 'on_time' => 2, 'pct' => 100, 'avg_minutes' => 9], $pick($rows['PT Sinar Logistik']['viriya']));
        $this->assertSame(['turns' => 2, 'on_time' => 1, 'pct' => 50, 'avg_minutes' => 1501], $pick($rows['PT Sinar Logistik']['customer']));
        // Senin 08.00 – Selasa 10.40 = 540 + 160 menit kerja, masih berjalan dan sudah lewat target.
        $this->assertSame(['turns' => 1, 'on_time' => 0, 'pct' => 0, 'avg_minutes' => 700], $pick($rows['PT Arta Finance']['viriya']));
        $this->assertSame(0, $rows['PT Arta Finance']['customer']['turns']);
        $this->assertNull($rows['PT Arta Finance']['customer']['pct']);
        $this->assertSame($arta->id, $rows['PT Arta Finance']['organization_id']);
        // Organisasi aktif tanpa tiket tetap tampil (bisa dipilih di filter); yang nonaktif tidak.
        $this->assertSame(0, $rows['PT Tanpa Tiket']['viriya']['turns']);
        $this->assertArrayNotHasKey('PT Sudah Tutup', $rows->all());

        Sanctum::actingAs($this->staff);
        $this->getJson('/api/portal/sla/assessment')->assertForbidden();
    }

    public function test_overdue_lists_open_tickets_waiting_past_target(): void
    {
        $org = Organization::factory()->create(['name' => 'PT Arta Finance']);
        $late = $this->ticket($org, '2026-11-30 08:00', []);                                   // menunggu Viriya, lewat 4 jam
        $this->ticket($org, '2026-12-01 10:00', []);                                           // baru 40 menit
        $waitCust = $this->ticket($org, '2026-11-20 08:00', [['2026-11-20 09:00', 's']]);       // menunggu customer > 3 hari kerja
        $this->ticket($org, '2026-11-20 08:00', [['2026-11-20 09:00', 's']], '2026-11-21 09:00'); // sudah ditutup
        Sanctum::actingAs($this->admin);

        $rows = $this->getJson('/api/portal/sla/overdue')->assertOk()->json('data');

        $this->assertEqualsCanonicalizing([[$late->id, 'viriya'], [$waitCust->id, 'customer']], array_map(fn ($r) => [$r['ticket_id'], $r['side']], $rows));
        $first = collect($rows)->firstWhere('ticket_id', $late->id);
        $this->assertSame('PT Arta Finance', $first['organization']);
        $this->assertSame($org->id, $first['organization_id']);
        $this->assertSame(700, $first['minutes']);
        $this->assertSame(240, $first['target_minutes']);
    }

    public function test_ticket_turns_for_staff_who_can_view_it(): void
    {
        $org = Organization::factory()->create();
        $t = $this->ticket($org, '2026-11-30 08:00', [['2026-11-30 09:00', 's']]);

        Sanctum::actingAs($this->admin);
        $res = $this->getJson("/api/portal/tickets/{$t->id}/sla")->assertOk();
        $this->assertSame(['viriya', 'customer'], array_column($res->json('data.turns'), 'side'));
        $this->assertSame('4 jam kerja', $res->json('data.targets.viriya'));

        Sanctum::actingAs(User::findOrFail($t->created_by));
        $this->getJson("/api/portal/tickets/{$t->id}/sla")->assertForbidden();
    }

    public function test_auth_me_reports_who_may_see_sla(): void
    {
        foreach ([[$this->admin, true], [$this->ceo, true], [$this->staff, false]] as [$u, $can]) {
            Sanctum::actingAs($u);
            $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.can_see_sla', $can);
        }
    }
}
