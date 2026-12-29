<?php

namespace Tests\Feature\Portal;

use App\Models\Ticket;
use App\Models\User;
use App\Services\Bell\BellService;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E T14: membuka tiket menandai terbaca lonceng tiket itu saja. */
class InboxTicketReadTest extends ApiTestCase
{
    private function ring(User $u, Ticket $t, int $n = 1): void
    {
        $bell = app(BellService::class);
        for ($i = 0; $i < $n; $i++) {
            $bell->push([$u], 'customer_reply', $t, 'Customer membalas', "{$t->ticket_number} · halo {$i}");
        }
    }

    public function test_marks_only_this_tickets_bells_of_this_user(): void
    {
        $me = $this->userWithRole('viriyastaff');
        $other = $this->userWithRole('viriyastaff');
        $a = Ticket::factory()->create();
        $b = Ticket::factory()->create();
        $this->ring($me, $a, 2);
        $this->ring($me, $b);
        $this->ring($other, $a);

        Sanctum::actingAs($me);
        $this->postJson("/api/portal/inbox/ticket/{$a->id}/read")->assertOk()->assertJsonPath('unread', 1);

        $this->assertSame(0, $me->unreadNotifications()->get()->filter(fn ($n) => (int) $n->data['ticket_id'] === $a->id)->count());
        $this->assertSame(1, $me->unreadNotifications()->count());
        $this->assertSame(1, $other->unreadNotifications()->count());
    }

    public function test_ticket_without_bells_is_fine(): void
    {
        $me = $this->userWithRole('custstaff');
        $t = Ticket::factory()->create();
        $this->ring($me, Ticket::factory()->create());

        Sanctum::actingAs($me);
        $this->postJson("/api/portal/inbox/ticket/{$t->id}/read")->assertOk()->assertJsonPath('unread', 1);
    }
}
