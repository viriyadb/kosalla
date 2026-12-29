<?php

namespace Tests\Feature\Ai;

use App\Models\Ticket;
use App\Models\TicketAiSummary;
use App\Models\TicketComment;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 4 Task 1: tanda internal `ai_assisted` + tabel ringkasan tiket. */
class TicketAiAssistedCommentTest extends ApiTestCase
{
    use AssistantFixtures;

    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id]);
    }

    public function test_staff_reply_with_ai_assisted_is_flagged(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => '<p>Halo Bapak</p>', 'ai_assisted' => true])->assertSuccessful();
        $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => '<p>Tanpa AI</p>'])->assertSuccessful();

        $this->assertSame([true, false], TicketComment::where('ticket_id', $this->ticket->id)->orderBy('id')->pluck('ai_assisted')->all());
    }

    public function test_customer_cannot_set_ai_assisted(): void
    {
        Sanctum::actingAs($this->customer);

        $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => '<p>Saya</p>', 'ai_assisted' => true])->assertSuccessful();

        $this->assertFalse(TicketComment::where('ticket_id', $this->ticket->id)->sole()->ai_assisted);
    }

    public function test_ai_assisted_never_in_comment_json(): void
    {
        $this->actingAsRole('superadmin');
        $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => '<p>Halo Bapak</p>', 'ai_assisted' => true])
            ->assertSuccessful()->assertJsonMissingPath('ai_assisted')->assertJsonMissingPath('comment.ai_assisted');

        Sanctum::actingAs($this->customer);
        $res = $this->getJson("/api/tickets/{$this->ticket->id}/comments")->assertOk();

        $this->assertCount(1, $res->json('comments'));
        $this->assertStringNotContainsString('ai_assisted', $res->getContent());
    }

    public function test_summary_latest_for_ticket(): void
    {
        $this->assertNull(TicketAiSummary::latestFor($this->ticket->id));
        TicketAiSummary::create(['ticket_id' => $this->ticket->id, 'masalah' => 'Lama', 'sudah_dicoba' => '-', 'posisi' => '-', 'message_count' => 1]);
        $new = TicketAiSummary::create(['ticket_id' => $this->ticket->id, 'masalah' => 'Baru', 'sudah_dicoba' => '-', 'posisi' => '-', 'message_count' => 2, 'created_by' => $this->customer->id]);

        $latest = TicketAiSummary::latestFor($this->ticket->id);

        $this->assertSame($new->id, $latest->id);
        $this->assertSame(2, $latest->message_count);
        $this->assertNotNull($latest->created_at);
    }
}
