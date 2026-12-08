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

        $this->s = compact('org', 'db', 'sari', 'budi', 'dian', 'cust', 'ticket');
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

        $res = $this->note([$this->s['budi']->id, $this->s['dian']->id])->assertCreated();

        $this->assertSame(['Budi Santoso', 'Dian Pratama'], array_column($res->json('mentions'), 'name'));
        $this->assertSame(2, DB::table('ticket_mentions')->where('ticket_id', $this->s['ticket']->id)->count());
        $row = DB::table('ticket_mentions')->where('user_id', $this->s['dian']->id)->first();
        $this->assertSame($this->s['sari']->id, (int) $row->mentioned_by);
        $this->assertSame((int) $res->json('id'), (int) $row->ticket_comment_id);

        Notification::assertSentTo($this->s['budi'], TicketMentionNotification::class);
        Notification::assertSentTo($this->s['dian'], TicketMentionNotification::class);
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

    public function test_mentioned_staff_from_other_team_can_open_the_ticket(): void
    {
        Sanctum::actingAs($this->s['dian']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}")->assertForbidden();

        Sanctum::actingAs($this->s['sari']);
        $this->note([$this->s['dian']->id])->assertCreated();

        Sanctum::actingAs($this->s['dian']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}")->assertOk();
        $this->getJson("/api/tickets/{$this->s['ticket']->id}/comments")->assertOk()
            ->assertJsonPath('comments.0.mentions.0.name', 'Dian Pratama');
    }

    public function test_candidates_are_viriya_staff_sorted_without_self(): void
    {
        $this->userWithRole('superadmin', ['name' => 'Admin Viriya']);
        Sanctum::actingAs($this->s['sari']);

        $res = $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/mention-candidates")->assertOk();

        $names = array_column($res->json('data'), 'name');
        $this->assertSame(['Admin Viriya', 'Budi Santoso', 'Dian Pratama'], $names);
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
}
