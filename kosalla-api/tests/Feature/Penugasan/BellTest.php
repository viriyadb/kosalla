<?php

namespace Tests\Feature\Penugasan;

use App\Models\Project;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Lonceng notifikasi (fitur 16 fase 2). */
class BellTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake(); // email tetap jalan, tapi tidak dikirim di test

        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org);
        $lead = $this->member($db, 'team-lead', ['name' => 'Budi Santoso']);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari Wulandari']);
        // Budi (lead) sedang pegang 2 tiket → Sari terpilih otomatis.
        $this->activeTicketFor($lead);
        $this->activeTicketFor($lead);
        $item = $this->productFor($org, $db);
        $cust = $this->customer($org, $location);
        $cust->forceFill(['name' => 'Hendra Gunawan'])->save();

        $this->s = compact('org', 'location', 'db', 'lead', 'sari', 'item', 'cust');
    }

    private function createTicket(array $extra = []): Ticket
    {
        Sanctum::actingAs($this->s['cust']);
        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($this->s['item'], $extra))->assertCreated()->json('data.id');

        return Ticket::findOrFail($id);
    }

    /** @return array<int,string> judul lonceng milik $user, terbaru dulu */
    private function titles(User $user): array
    {
        return $user->fresh()->notifications()->reorder()->orderByDesc('seq')->get()->map(fn ($n) => $n->data['title'])->all();
    }

    private function comment(User $as, Ticket $t, array $data)
    {
        Sanctum::actingAs($as);

        return $this->postJson("/api/tickets/{$t->id}/comments", $data)->assertCreated();
    }

    public function test_new_ticket_rings_the_automatic_pic_only(): void
    {
        $t = $this->createTicket();

        $this->assertSame(['Tiket ditugaskan ke Anda'], $this->titles($this->s['sari']));
        $n = $this->s['sari']->fresh()->notifications()->first();
        $this->assertSame($t->id, $n->data['ticket_id']);
        $this->assertSame($t->ticket_number, $n->data['ticket_number']);
        $this->assertStringContainsString('Query laporan stok lambat', $n->data['message']);
        $this->assertSame([], $this->titles($this->s['cust']));
        $this->assertSame([], $this->titles($this->s['lead']));
    }

    public function test_public_replies_ring_the_other_side_and_internal_notes_never_reach_the_customer(): void
    {
        $t = $this->createTicket();

        $this->comment($this->s['cust'], $t, ['body' => '<p>Masih sama.</p>']);
        $this->assertSame('Customer membalas', $this->titles($this->s['sari'])[0]);

        $this->comment($this->s['sari'], $t, ['body' => '<p>Kami cek.</p>']);
        $this->assertSame(['Viriya membalas tiket Anda'], $this->titles($this->s['cust']));

        $this->comment($this->s['sari'], $t, ['body' => '<p>Rahasia.</p>', 'is_internal' => true]);
        $this->assertCount(1, $this->titles($this->s['cust']));
    }

    public function test_customer_reply_without_pic_rings_the_division_leads(): void
    {
        $t = Ticket::factory()->create(['organization_id' => $this->s['org']->id, 'team_group_id' => $this->s['db']->id, 'assigned_to' => null, 'created_by' => $this->s['cust']->id, 'status' => 'open']);

        $this->comment($this->s['cust'], $t, ['body' => '<p>Halo?</p>']);

        $this->assertSame(['Customer membalas'], $this->titles($this->s['lead']));
    }

    // --- B1 (revisi pasca-E2E): customer membalas saat PIC tidak tersedia → juga ke Team Lead ---

    private function sariTicket(array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'organization_id' => $this->s['org']->id, 'team_group_id' => $this->s['db']->id,
            'assigned_to' => $this->s['sari']->id, 'created_by' => $this->s['cust']->id, 'status' => 'open',
        ], $attrs));
    }

    public function test_customer_reply_while_pic_on_leave_rings_and_mails_the_lead(): void
    {
        $t = $this->sariTicket();
        \App\Models\UserUnavailability::create(['user_id' => $this->s['sari']->id, 'until_date' => now('Asia/Jakarta')->addDays(2)->toDateString(), 'reason' => 'Cuti']);

        $this->comment($this->s['cust'], $t, ['body' => '<p>Halo?</p>']);

        $this->assertSame(['Customer membalas'], $this->titles($this->s['sari']));
        $leadTitles = $this->titles($this->s['lead']);
        $this->assertCount(1, $leadTitles);
        $this->assertStringStartsWith('Customer membalas · PIC sedang Cuti s.d.', $leadTitles[0]);
        $n = $this->s['lead']->fresh()->notifications()->first();
        $this->assertSame('customer_reply_away', $n->data['kind']);
        $this->assertStringContainsString('Sari Wulandari', $n->data['message']);
        $this->assertStringContainsString('Balas atau alihkan tiket ini.', $n->data['message']);
        Notification::assertSentTo($this->s['lead'], \App\Notifications\TicketChatNotification::class);
    }

    public function test_pic_available_does_not_involve_the_lead(): void
    {
        $t = $this->sariTicket();

        $this->comment($this->s['cust'], $t, ['body' => '<p>Halo?</p>']);

        // Lonceng hanya ke PIC; email TL tetap mengikuti siaran tim seperti sebelumnya.
        $this->assertSame([], $this->titles($this->s['lead']));
    }

    public function test_pic_away_on_ticket_without_division_is_safe(): void
    {
        $t = $this->sariTicket(['team_group_id' => null]);
        \App\Models\UserUnavailability::create(['user_id' => $this->s['sari']->id, 'until_date' => now('Asia/Jakarta')->addDays(2)->toDateString(), 'reason' => 'Cuti']);

        $this->comment($this->s['cust'], $t, ['body' => '<p>Halo?</p>']);

        $this->assertSame([], $this->titles($this->s['lead']));
    }

    public function test_mention_rings_the_mentioned_colleague(): void
    {
        $t = $this->createTicket();

        $this->comment($this->s['sari'], $t, ['body' => '<p>Tolong cek index.</p>', 'is_internal' => true, 'mention_ids' => [$this->s['lead']->id]]);

        $this->assertSame(['Anda disebut oleh Sari Wulandari'], $this->titles($this->s['lead']));
        $this->assertStringContainsString('Tolong cek index.', $this->s['lead']->fresh()->notifications()->first()->data['message']);
    }

    public function test_change_pic_rings_new_and_old_pic_but_not_the_lead_who_did_it(): void
    {
        $t = $this->createTicket();
        $andi = $this->member($this->s['db'], 'engineer-staff', ['name' => 'Andi Pratama']);
        Sanctum::actingAs($this->s['lead']);

        $this->patchJson("/api/portal/tickets/{$t->id}/pic", ['user_id' => $andi->id, 'reason' => 'Cuti'])->assertOk();

        $this->assertSame(['PIC diganti ke Anda'], $this->titles($andi));
        $this->assertStringContainsString('Cuti', $andi->fresh()->notifications()->first()->data['message']);
        $this->assertSame('Tiket dialihkan dari Anda', $this->titles($this->s['sari'])[0]);
        $this->assertSame([], $this->titles($this->s['lead']));
    }

    public function test_transfer_rings_the_previous_pic_and_the_new_pic(): void
    {
        $t = $this->createTicket();
        $other = $this->division($this->s['org'], 'Divisi Jaringan');
        $dina = $this->member($other, 'team-lead', ['name' => 'Dina Jaringan']);
        Sanctum::actingAs($this->s['lead']);

        $this->patchJson("/api/portal/tickets/{$t->id}/transfer", ['to_team_group_id' => $other->id, 'note' => 'Masalah jaringan'])->assertOk();

        $this->assertSame('Tiket dialihkan dari Anda', $this->titles($this->s['sari'])[0]);
        $msg = $this->s['sari']->fresh()->notifications()->reorder()->orderByDesc('seq')->first()->data['message'];
        $this->assertStringContainsString('Divisi Jaringan', $msg);
        $this->assertStringContainsString('Masalah jaringan', $msg);
        $this->assertSame(['Tiket ditugaskan ke Anda'], $this->titles($dina));
        $this->assertSame([], $this->titles($this->s['lead']));
    }

    public function test_closing_rings_the_reporter_and_not_the_closer(): void
    {
        $t = $this->createTicket();
        Sanctum::actingAs($this->s['sari']);

        $this->patchJson("/api/tickets/{$t->id}/close")->assertOk();

        $this->assertSame(['Tiket ditutup'], $this->titles($this->s['cust']));
        $this->assertSame(['Tiket ditugaskan ke Anda'], $this->titles($this->s['sari']));
    }

    public function test_pm_queue_rings_the_pm(): void
    {
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']);
        $project = Project::create(['organization_id' => $this->s['org']->id, 'name' => 'Migrasi', 'pm_user_id' => $pm->id, 'is_active' => true]);
        // Dua divisi: proyek satu divisi + produk divisi itu kini langsung ke divisi (PmSingleDivisionTest).
        $project->teamGroups()->sync([$this->s['db']->id, $this->division($this->s['org'], 'Divisi Aplikasi')->id]);

        $this->createTicket(['project_id' => $project->id]);

        $this->assertSame(['Tiket baru menunggu distribusi'], $this->titles($pm));
        $this->assertSame([], $this->titles($this->s['sari']));
    }

    public function test_waiting_ticket_rings_the_division_leads(): void
    {
        // Semua anggota tidak tersedia → tiket menunggu PIC.
        foreach ([$this->s['lead'], $this->s['sari']] as $u) {
            \App\Models\UserUnavailability::create(['user_id' => $u->id, 'reason' => 'Cuti', 'until_date' => now()->addDays(3)->toDateString(), 'created_by' => $u->id]);
        }

        $this->createTicket();

        $this->assertSame(['Tiket menunggu PIC'], $this->titles($this->s['lead']));
    }

    public function test_inactive_accounts_get_no_bell(): void
    {
        $this->s['cust']->forceFill(['deactivated_at' => now()])->save();
        $t = Ticket::factory()->create(['organization_id' => $this->s['org']->id, 'assigned_to' => $this->s['sari']->id, 'team_group_id' => $this->s['db']->id, 'created_by' => $this->s['cust']->id, 'status' => 'open']);

        $this->comment($this->s['sari'], $t, ['body' => '<p>Kami cek.</p>']);

        $this->assertSame([], $this->titles($this->s['cust']));
    }

    public function test_inbox_lists_counts_and_marks_read(): void
    {
        $t = $this->createTicket();
        $this->comment($this->s['cust'], $t, ['body' => '<p>Masih sama.</p>']);
        Sanctum::actingAs($this->s['sari']);

        $res = $this->getJson('/api/portal/inbox')->assertOk();
        $this->assertSame(2, $res->json('unread'));
        $this->assertSame(['Customer membalas', 'Tiket ditugaskan ke Anda'], array_column($res->json('data'), 'title'));
        $this->assertSame($t->id, $res->json('data.0.ticket_id'));
        $this->assertNull($res->json('data.0.read_at'));

        $id = $res->json('data.1.id');
        $this->postJson("/api/portal/inbox/{$id}/read")->assertOk();
        $this->getJson('/api/portal/inbox/count')->assertOk()->assertJsonPath('unread', 1);
        $this->assertSame(['Customer membalas'], array_column($this->getJson('/api/portal/inbox?filter=unread')->json('data'), 'title'));

        $this->postJson('/api/portal/inbox/read-all')->assertOk();
        $this->getJson('/api/portal/inbox/count')->assertJsonPath('unread', 0);
    }

    public function test_cannot_read_someone_elses_notification(): void
    {
        $this->createTicket();
        $id = $this->s['sari']->fresh()->notifications()->first()->id;
        Sanctum::actingAs($this->s['lead']);

        $this->postJson("/api/portal/inbox/{$id}/read")->assertNotFound();
        $this->assertNull($this->s['sari']->fresh()->notifications()->first()->read_at);
    }

    public function test_prune_removes_items_older_than_90_days(): void
    {
        $this->createTicket();
        $old = $this->s['sari']->notifications()->create([
            'id' => (string) Str::uuid(), 'type' => 'bell', 'data' => ['title' => 'Lama'],
        ]);
        $old->forceFill(['created_at' => now()->subDays(91)])->save();

        $this->artisan('inbox:prune')->assertSuccessful();

        $this->assertSame(['Tiket ditugaskan ke Anda'], $this->titles($this->s['sari']));
    }
}
