<?php

namespace Tests\Feature\Penugasan;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Notifications\TicketChatNotification;
use App\Notifications\TicketMentionNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Mention rekan di catatan internal (fitur 14). */
class MentionTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $budi = $this->member($db, 'engineer-staff', ['name' => 'Budi Santoso']);
        // Tim kedua yang juga memegang organisasi ini.
        $appTeam = $this->division($org, 'Divisi Aplikasi');
        $rani = $this->member($appTeam, 'engineer-staff', ['name' => 'Rani Aplikasi']);
        // Staf tim lain yang TIDAK di-attach ke org tiket.
        [$otherOrg] = $this->orgWithContract();
        $net = $this->division($otherOrg, 'Divisi Jaringan');
        $dian = $this->member($net, 'engineer-staff', ['name' => 'Dian Pratama']);
        $cust = $this->customer($org, $location);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $db->id,
            'assigned_to'     => $sari->id,
            'status'          => 'open',
            'priority'        => 'high',
            'created_by'      => $cust->id,
        ]);

        $this->s = compact('org', 'db', 'sari', 'budi', 'rani', 'dian', 'cust', 'ticket');
    }

    private function note(array $mentionIds, bool $internal = true, string $body = '<p>Tolong cek index.</p>')
    {
        return $this->postJson("/api/tickets/{$this->s['ticket']->id}/comments", [
            'body'        => $body,
            'is_internal' => $internal,
            'mention_ids' => $mentionIds,
        ]);
    }

    public function test_internal_note_records_mentions_and_emails_only_the_mention(): void
    {
        Sanctum::actingAs($this->s['sari']);

        // Budi (divisi tiket) dan Rani (tim kedua yang juga memegang organisasi ini).
        $res = $this->note([$this->s['budi']->id, $this->s['rani']->id])->assertCreated();

        $this->assertSame(['Budi Santoso', 'Rani Aplikasi'], array_column($res->json('mentions'), 'name'));
        $this->assertSame(2, DB::table('ticket_mentions')->where('ticket_id', $this->s['ticket']->id)->count());
        $row = DB::table('ticket_mentions')->where('user_id', $this->s['rani']->id)->first();
        $this->assertSame($this->s['sari']->id, (int) $row->mentioned_by);
        $this->assertSame((int) $res->json('id'), (int) $row->ticket_comment_id);

        Notification::assertSentTo($this->s['budi'], TicketMentionNotification::class);
        Notification::assertSentTo($this->s['rani'], TicketMentionNotification::class);
        // Tidak dobel: yang disebut tidak ikut email catatan internal biasa.
        Notification::assertNotSentTo($this->s['budi'], TicketChatNotification::class);
        Notification::assertNotSentTo($this->s['cust'], TicketMentionNotification::class);
    }

    public function test_public_reply_ignores_mentions(): void
    {
        Sanctum::actingAs($this->s['sari']);

        $this->note([$this->s['budi']->id], false)->assertCreated()->assertJsonPath('mentions', []);

        $this->assertSame(0, DB::table('ticket_mentions')->count());
        Notification::assertNotSentTo($this->s['budi'], TicketMentionNotification::class);
    }

    public function test_customer_cannot_mention(): void
    {
        Sanctum::actingAs($this->s['cust']);

        $this->note([$this->s['budi']->id])->assertCreated();

        $this->assertSame(0, DB::table('ticket_mentions')->count());
    }

    public function test_self_customer_and_unknown_ids_are_ignored(): void
    {
        Sanctum::actingAs($this->s['sari']);

        $res = $this->note([$this->s['sari']->id, $this->s['cust']->id, 999999, $this->s['budi']->id, $this->s['budi']->id])->assertCreated();

        $this->assertSame(['Budi Santoso'], array_column($res->json('mentions'), 'name'));
        $this->assertSame(1, DB::table('ticket_mentions')->count());
    }

    public function test_at_most_ten_mentions(): void
    {
        Sanctum::actingAs($this->s['sari']);

        $this->note(range(1, 11))->assertStatus(422)->assertJsonValidationErrors('mention_ids');
    }

    public function test_staff_of_a_team_not_holding_the_organisation_cannot_be_mentioned_nor_gain_access(): void
    {
        Sanctum::actingAs($this->s['sari']);
        $this->note([$this->s['dian']->id])->assertCreated()->assertJsonPath('mentions', []);

        $this->assertSame(0, DB::table('ticket_mentions')->count());
        Notification::assertNotSentTo($this->s['dian'], TicketMentionNotification::class);
        Sanctum::actingAs($this->s['dian']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}")->assertForbidden();
    }

    public function test_project_pm_ceo_and_superadmin_can_be_mentioned(): void
    {
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina PM']);
        $project = \App\Models\Project::create(['organization_id' => $this->s['org']->id, 'name' => 'Migrasi', 'pm_user_id' => $pm->id, 'is_active' => true]);
        $this->s['ticket']->forceFill(['project_id' => $project->id])->save();
        $ceo = $this->userWithRole('viriyastaff', ['name' => 'Bambang CEO', 'is_ceo' => true]);
        $admin = $this->userWithRole('superadmin', ['name' => 'Admin Viriya']);
        Sanctum::actingAs($this->s['sari']);

        $res = $this->note([$pm->id, $ceo->id, $admin->id])->assertCreated();

        $this->assertSame(['Rina PM', 'Bambang CEO', 'Admin Viriya'], array_column($res->json('mentions'), 'name'));
    }

    public function test_candidates_are_only_people_who_can_see_the_ticket_ticket_division_first(): void
    {
        $this->userWithRole('superadmin', ['name' => 'Admin Viriya']);
        $this->userWithRole('viriyastaff', ['name' => 'Bambang CEO', 'is_ceo' => true]);
        Sanctum::actingAs($this->s['sari']);

        $res = $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/mention-candidates")->assertOk();

        // Divisi tiket dulu (Budi), lalu yang lain urut nama. Dian (tim yang tidak memegang org) tidak ada.
        $this->assertSame(
            [['Budi Santoso', 'Divisi Database'], ['Admin Viriya', 'Admin · hanya email'], ['Bambang CEO', 'CEO'], ['Rani Aplikasi', 'Divisi Aplikasi']],
            array_map(fn ($r) => [$r['name'], $r['team']], $res->json('data'))
        );
    }

    public function test_candidates_forbidden_for_customer_and_staff_without_access(): void
    {
        Sanctum::actingAs($this->s['cust']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/mention-candidates")->assertForbidden();

        Sanctum::actingAs($this->s['dian']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/mention-candidates")->assertForbidden();
    }

    public function test_my_tickets_lists_open_tickets_where_i_am_mentioned(): void
    {
        $ticket = $this->s['ticket'];
        $closed = Ticket::factory()->create(['organization_id' => $this->s['org']->id, 'status' => 'closed']);
        $mine = $this->activeTicketFor($this->s['budi'], ['organization_id' => $this->s['org']->id]);
        foreach ([$ticket, $closed, $mine] as $t) {
            $c = TicketComment::create(['ticket_id' => $t->id, 'user_id' => $this->s['sari']->id, 'is_internal' => true, 'body' => 'x']);
            DB::table('ticket_mentions')->insert([
                'ticket_id' => $t->id, 'ticket_comment_id' => $c->id, 'user_id' => $this->s['budi']->id,
                'mentioned_by' => $this->s['sari']->id, 'created_at' => now()->subHour(), 'updated_at' => now()->subHour(),
            ]);
        }
        // Mention terbaru di tiket yang sama → "Disebut oleh" mengikuti yang terbaru.
        $dianOnTicket = $this->s['dian'];
        $c = TicketComment::create(['ticket_id' => $ticket->id, 'user_id' => $dianOnTicket->id, 'is_internal' => true, 'body' => 'y']);
        DB::table('ticket_mentions')->insert([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => $c->id, 'user_id' => $this->s['budi']->id,
            'mentioned_by' => $dianOnTicket->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Sanctum::actingAs($this->s['budi']);

        $res = $this->getJson('/api/portal/my-tickets')->assertOk();

        $this->assertSame([$mine->id], array_column($res->json('data'), 'id'));
        $this->assertSame([$ticket->id], array_column($res->json('mentioned'), 'id'));
        $this->assertSame('Dian Pratama', $res->json('mentioned.0.mentioned_by'));
        $this->assertNotNull($res->json('mentioned.0.mentioned_at'));
    }

    public function test_mentioned_list_hides_tickets_i_can_no_longer_see(): void
    {
        // Disebut dulu, lalu timnya tidak lagi memegang organisasi tiket itu:
        // subjek dan nama organisasinya tidak boleh tetap tampil.
        $otherOrg = \App\Models\Organization::factory()->create();
        $gone = Ticket::factory()->create(['organization_id' => $otherOrg->id, 'status' => 'open', 'subject' => 'Rahasia org lain']);
        $c = TicketComment::create(['ticket_id' => $gone->id, 'user_id' => $this->s['sari']->id, 'is_internal' => true, 'body' => 'x']);
        DB::table('ticket_mentions')->insert([
            'ticket_id' => $gone->id, 'ticket_comment_id' => $c->id, 'user_id' => $this->s['budi']->id,
            'mentioned_by' => $this->s['sari']->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Sanctum::actingAs($this->s['budi']);

        $res = $this->getJson('/api/portal/my-tickets')->assertOk();

        $this->assertNotContains($gone->id, array_column($res->json('mentioned'), 'id'));
        $this->assertStringNotContainsString('Rahasia org lain', $res->getContent());
    }
}
