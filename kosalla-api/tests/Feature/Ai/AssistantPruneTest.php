<?php

namespace Tests\Feature\Ai;

use App\Models\AssistantConversation;
use App\Models\AssistantMessage;
use App\Models\Ticket;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 5: percakapan tanpa tiket dihapus setelah 90 hari; yang bertiket disimpan. */
class AssistantPruneTest extends ApiTestCase
{
    use AssistantFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
    }

    private function conv(int $daysAgo, ?int $ticketId = null): AssistantConversation
    {
        $c = AssistantConversation::create(['organization_id' => $this->org->id, 'user_id' => $this->customer->id, 'ticket_id' => $ticketId]);
        $c->messages()->create(['role' => 'user', 'content' => 'Halo']);
        DB::table('assistant_conversations')->where('id', $c->id)->update(['updated_at' => now()->subDays($daysAgo)]);

        return $c;
    }

    public function test_prune_deletes_old_unlinked_only(): void
    {
        $old = $this->conv(91);
        $oldWithTicket = $this->conv(91, Ticket::factory()->create(['organization_id' => $this->org->id])->id);
        $recent = $this->conv(89);

        $this->artisan('assistant:prune')->assertSuccessful();

        $this->assertNull(AssistantConversation::find($old->id));
        $this->assertSame(0, AssistantMessage::where('assistant_conversation_id', $old->id)->count());
        $this->assertNotNull(AssistantConversation::find($oldWithTicket->id));
        $this->assertNotNull(AssistantConversation::find($recent->id));
    }

    public function test_prune_is_scheduled_daily(): void
    {
        $events = collect(app(\Illuminate\Console\Scheduling\Schedule::class)->events())
            ->filter(fn ($e) => str_contains((string) $e->command, 'assistant:prune'));

        $this->assertCount(1, $events);
        $this->assertSame('30 1 * * *', $events->first()->expression);
        $this->assertSame('Asia/Jakarta', $events->first()->timezone);
    }
}
