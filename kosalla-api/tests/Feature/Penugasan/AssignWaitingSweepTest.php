<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketAssignedNotification;
use App\Services\Assignment\AvailabilityChecker;
use App\Services\Assignment\TicketAssignmentService;
use Carbon\CarbonInterface;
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
        // Kunci overlap kedaluwarsa setelah 10 menit (bukan default 24 jam).
        $this->assertSame(10, $event->expiresAt);
    }

    public function test_sweep_processes_every_waiting_ticket_beyond_one_chunk(): void
    {
        // orderBy(assignment_waiting_since) + chunkById melewatkan baris: id
        // kecil yang menunggu paling singkat tertinggal setelah chunk pertama.
        $team = $this->division(Organization::factory()->create());
        $this->member($team);
        $orgId = Organization::factory()->create()->id;
        $tickets = collect(range(0, 100))->map(fn ($i) => $this->waitingTicket($team->id, [
            'organization_id'          => $orgId,
            'assignment_waiting_since' => now()->subMinutes($i + 1),
        ]));

        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $this->assertSame(0, Ticket::whereIn('id', $tickets->pluck('id'))->whereNull('assigned_to')->count());
    }

    public function test_sweep_skips_ticket_that_got_a_pic_after_the_chunk_was_loaded(): void
    {
        $team = $this->division(Organization::factory()->create());
        $pic = $this->member($team);
        $lead = $this->member($team, 'team-lead');
        $first = $this->waitingTicket($team->id);
        $second = $this->waitingTicket($team->id);

        // Saat sweep memproses tiket pertama, Team Lead menetapkan PIC tiket
        // kedua (chunk sudah dimuat dengan data lama).
        $this->app->instance(AvailabilityChecker::class, new class($second->id, $lead->id) implements AvailabilityChecker {
            private bool $done = false;

            public function __construct(private int $ticketId, private int $leadId) {}

            public function unavailable(array $userIds, CarbonInterface $at): array
            {
                if (!$this->done) {
                    $this->done = true;
                    Ticket::whereKey($this->ticketId)->update([
                        'assigned_to'              => $this->leadId,
                        'assignment_waiting_since' => null,
                    ]);
                }

                return [];
            }
        });

        $this->artisan('tickets:assign-waiting')->assertSuccessful();

        $this->assertNotNull($first->fresh()->assigned_to);
        $this->assertSame($lead->id, (int) $second->fresh()->assigned_to);
        $this->assertSame(0, $second->events()->count());
        Notification::assertSentTimes(TicketAssignedNotification::class, 1);
    }

    public function test_sweep_assign_bails_out_when_ticket_changed_after_loading(): void
    {
        $team = $this->division(Organization::factory()->create());
        $other = $this->division(Organization::factory()->create(), 'Divisi Jaringan');
        $this->member($team);
        $someone = $this->member($other);
        $service = app(TicketAssignmentService::class);

        $changes = [
            'dapat PIC'       => ['assigned_to' => $someone->id],
            'dilempar'        => ['team_group_id' => $other->id],
            'ditutup'         => ['status' => 'closed'],
            'tidak menunggu'  => ['assignment_waiting_since' => null],
        ];

        foreach ($changes as $label => $change) {
            $stale = $this->waitingTicket($team->id);
            Ticket::whereKey($stale->id)->update($change);
            $before = Ticket::find($stale->id)->getAttributes();

            $result = $service->autoAssign($stale, TicketAssignmentService::SOURCE_SWEEP, false);

            $this->assertNull($result, $label);
            $this->assertEquals($before, Ticket::find($stale->id)->getAttributes(), $label);
            $this->assertSame(0, $stale->events()->count(), $label);
        }
    }
}
