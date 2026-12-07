<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketAssignedNotification;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\ApiTestCase;

/** Sweep berkala tiket yang menunggu PIC (SPEC "Sweep tiket menunggu"). */
class AssignWaitingSweepTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    private function waitingTicket(int $teamId, array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'organization_id'          => Organization::factory()->create()->id,
            'team_group_id'            => $teamId,
            'assigned_to'              => null,
            'status'                   => 'open',
            'assignment_waiting_since' => now()->subHour(),
        ], $attrs));
    }

    public function test_waiting_ticket_gets_pic_when_someone_is_available(): void
    {
        $team = $this->division(Organization::factory()->create());
        $pic = $this->member($team);
        $ticket = $this->waitingTicket($team->id);

        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $fresh = $ticket->fresh();
        $this->assertSame($pic->id, (int) $fresh->assigned_to);
        $this->assertNull($fresh->assignment_waiting_since);
        $this->assertNotNull($fresh->assigned_at);
        $ev = $ticket->events()->first();
        $this->assertSame('pic_auto', $ev->type);
        $this->assertSame('sweep', $ev->meta['source']);
        Notification::assertSentTo($pic, TicketAssignedNotification::class, fn ($n) => $n->audience === 'new' && $n->byUserName === null);
    }

    public function test_legacy_and_closed_tickets_are_never_touched(): void
    {
        $team = $this->division(Organization::factory()->create());
        $this->member($team);
        $legacy = $this->waitingTicket($team->id, ['assignment_waiting_since' => null]);
        $closed = $this->waitingTicket($team->id, ['status' => 'closed']);

        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $this->assertNull($legacy->fresh()->assigned_to);
        $this->assertNull($closed->fresh()->assigned_to);
        $this->assertSame(0, TicketEvent::whereIn('ticket_id', [$legacy->id, $closed->id])->count());
    }

    public function test_still_no_candidate_adds_no_event(): void
    {
        $team = $this->division(Organization::factory()->create());
        $ticket = $this->waitingTicket($team->id);
        $since = $ticket->assignment_waiting_since;

        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $fresh = $ticket->fresh();
        $this->assertNull($fresh->assigned_to);
        $this->assertEquals($since->toDateTimeString(), $fresh->assignment_waiting_since->toDateTimeString());
        $this->assertSame(0, $ticket->events()->count());
        Notification::assertNothingSent();
    }

    public function test_sweep_is_scheduled_every_ten_minutes(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($e) => str_contains((string) $e->command, 'tickets:assign-waiting'));

        $this->assertNotNull($event);
        $this->assertSame('*/10 * * * *', $event->expression);
        $this->assertTrue($event->withoutOverlapping);
    }
}
