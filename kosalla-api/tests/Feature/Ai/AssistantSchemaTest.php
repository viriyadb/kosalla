<?php

namespace Tests\Feature\Ai;

use App\Models\AssistantConversation;
use App\Models\AssistantMessage;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 1: tabel percakapan Asisten. */
class AssistantSchemaTest extends ApiTestCase
{
    private function conversation(): AssistantConversation
    {
        $org = Organization::factory()->create();
        $user = $this->userWithRole('custstaff', ['organization_id' => $org->id]);

        return AssistantConversation::create(['organization_id' => $org->id, 'user_id' => $user->id]);
    }

    private function say(AssistantConversation $c, string $role, string $content, array $extra = []): AssistantMessage
    {
        return $c->messages()->create(array_merge(['role' => $role, 'content' => $content], $extra));
    }

    public function test_defaults_and_message_order(): void
    {
        $c = $this->conversation()->fresh();
        $this->say($c, 'user', 'Halo');
        $this->say($c, 'assistant', 'Halo juga', ['sources' => [['type' => 'kb', 'title' => 'A', 'page' => null]]]);

        $this->assertSame('portal', $c->channel);
        $this->assertNull($c->outcome);
        $this->assertNull($c->ticket_id);
        $this->assertSame(['user', 'assistant'], $c->messages()->pluck('role')->all());
        $m = $c->messages()->get()[1];
        $this->assertSame('A', $m->sources[0]['title']);
        $this->assertFalse($m->unanswered);
        $this->assertFalse($m->blocked);
        $this->assertNull($m->feedback);
    }

    public function test_offer_ticket_after_unanswered_marker(): void
    {
        $c = $this->conversation();
        $this->say($c, 'user', 'Tanya');
        $this->say($c, 'assistant', 'Jawab');
        $this->assertFalse($c->fresh()->offerTicket());

        $this->say($c, 'user', 'Tanya lagi');
        $this->say($c, 'assistant', 'Maaf', ['unanswered' => true]);
        $this->assertTrue($c->fresh()->offerTicket());
    }

    public function test_offer_ticket_after_two_negative_feedbacks(): void
    {
        $c = $this->conversation();
        $this->say($c, 'assistant', 'A', ['feedback' => 'belum']);
        $this->say($c, 'assistant', 'B', ['feedback' => 'terjawab']);
        $this->assertFalse($c->fresh()->offerTicket());

        $this->say($c, 'assistant', 'C', ['feedback' => 'belum']);
        $this->assertTrue($c->fresh()->offerTicket());
    }

    public function test_first_question_is_first_user_message(): void
    {
        $c = $this->conversation();
        $this->assertNull($c->firstQuestion());
        $this->say($c, 'user', 'Pertanyaan pertama');
        $this->say($c, 'assistant', 'Jawab');
        $this->say($c, 'user', 'Kedua');

        $this->assertSame('Pertanyaan pertama', $c->fresh()->firstQuestion());
    }

    public function test_deleting_conversation_cascades_messages(): void
    {
        $c = $this->conversation();
        $this->say($c, 'user', 'Halo');

        $c->delete();

        $this->assertSame(0, AssistantMessage::where('assistant_conversation_id', $c->id)->count());
    }
}
