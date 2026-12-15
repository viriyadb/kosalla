<?php

namespace Tests\Feature\Ai;

use App\Models\AssistantConversation;
use App\Models\Contract;
use App\Models\Location;
use App\Models\Ticket;
use App\Services\Ai\AssistantService;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 5: percakapan yang jadi tiket + catatan "Sebelum tiket dibuat" (staf). */
class AssistantTicketLinkTest extends ApiTestCase
{
    use AssistantFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $location = Location::factory()->create(['organization_id' => $this->org->id]);
        $this->customer->update(['location_id' => $location->id]);
        Contract::factory()->create([
            'organization_id' => $this->org->id, 'status' => 'active',
            'start_date' => now()->subDay(), 'end_date' => now()->addYear(),
        ]);
    }

    private function createTicket(?int $conversationId): int
    {
        Sanctum::actingAs($this->customer);

        return $this->postJson('/api/portal/tickets', array_filter([
            'subject' => 'Database lambat',
            'description_html' => '<p>Mohon dibantu.</p>',
            'category' => 'software',
            'assistant_conversation_id' => $conversationId,
        ]))->assertStatus(201)->json('data.id') ?? Ticket::latest('id')->value('id');
    }

    public function test_creating_ticket_links_own_conversation(): void
    {
        $c = app(AssistantService::class)->start($this->customer);
        app(AssistantService::class)->reply($c, 'Database lambat');

        $ticketId = $this->createTicket($c->id);

        $this->assertSame($ticketId, $c->fresh()->ticket_id);
        $this->assertSame('jadi_tiket', $c->fresh()->outcome);
    }

    public function test_foreign_or_linked_conversation_is_ignored_but_ticket_created(): void
    {
        $other = $this->userWithRole('custstaff', ['organization_id' => $this->org->id]);
        $foreign = app(AssistantService::class)->start($other);

        $ticketId = $this->createTicket($foreign->id);

        $this->assertNotNull(Ticket::find($ticketId));
        $this->assertNull($foreign->fresh()->ticket_id);

        $this->createTicket(999999);
        $this->assertSame(2, Ticket::where('organization_id', $this->org->id)->count());
    }

    public function test_staff_reads_pre_ticket_conversation(): void
    {
        $c = app(AssistantService::class)->start($this->customer);
        app(AssistantService::class)->reply($c, 'Database lambat');
        $ticketId = $this->createTicket($c->id);

        $this->actingAsRole('superadmin');
        $res = $this->getJson("/api/tickets/{$ticketId}/assistant-conversation")->assertOk();

        $res->assertJsonPath('conversation.id', $c->id)
            ->assertJsonPath('conversation.messages.0.role', 'user')
            ->assertJsonPath('conversation.messages.0.content', 'Database lambat')
            ->assertJsonPath('conversation.messages.1.role', 'assistant');

        $plain = Ticket::factory()->create(['organization_id' => $this->org->id]);
        $this->getJson("/api/tickets/{$plain->id}/assistant-conversation")->assertOk()->assertJsonPath('conversation', null);
    }

    public function test_customer_gets_403_for_pre_ticket_conversation(): void
    {
        $c = app(AssistantService::class)->start($this->customer);
        $ticketId = $this->createTicket($c->id);

        Sanctum::actingAs($this->customer);
        $this->getJson("/api/tickets/{$ticketId}/assistant-conversation")->assertForbidden();
    }

    public function test_staff_outside_visibility_gets_403(): void
    {
        $c = app(AssistantService::class)->start($this->customer);
        $ticketId = $this->createTicket($c->id);

        $staff = $this->userWithRole('viriyastaff');
        $team = \App\Models\TeamGroup::factory()->create();
        $staff->teamGroups()->attach($team->id, ['role' => 'engineer-staff', 'is_active' => true]);
        Sanctum::actingAs($staff);

        $this->getJson("/api/tickets/{$ticketId}/assistant-conversation")->assertForbidden();
        $this->assertSame(1, AssistantConversation::count());
    }
}
