<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\ApiTestCase;

/**
 * Penguncian penulisan penugasan: kunci baris tiket (SELECT ... FOR UPDATE)
 * di autoAssign/changePic/transfer + kunci advisory per divisi saat memilih PIC.
 * Satu koneksi tidak bisa mensimulasikan dua transaksi, jadi yang diuji:
 * (1) query kuncinya benar-benar dijalankan, (2) keputusan memakai baris
 * terbaru dari DB, bukan model yang sudah basi.
 */
class AssignmentLockTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    private function service(): TicketAssignmentService
    {
        return app(TicketAssignmentService::class);
    }

    /** @return array<int, array{sql:string,bindings:array}> */
    private function captureQueries(callable $fn): array
    {
        $queries = [];
        DB::listen(function (QueryExecuted $q) use (&$queries) {
            $queries[] = ['sql' => strtolower($q->sql), 'bindings' => $q->bindings];
        });
        $fn();

        return $queries;
    }

    private function hasTicketRowLock(array $queries, int $ticketId): bool
    {
        return collect($queries)->contains(fn ($q) => str_contains($q['sql'], 'from "tickets"')
            && str_contains($q['sql'], 'for update')
            && in_array($ticketId, array_map('intval', $q['bindings']), true));
    }

    private function scenario(): array
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $lead = $this->member($team, 'team-lead');
        $sari = $this->member($team);
        $andi = $this->member($team);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $team->id,
            'assigned_to'     => $sari->id,
            'status'          => 'open',
        ]);

        return [$ticket, $team, $lead, $sari, $andi, $org];
    }

    public function test_auto_assign_takes_division_advisory_lock_and_ticket_row_lock(): void
    {
        [$ticket, $team] = $this->scenario();
        $ticket->forceFill(['assigned_to' => null])->save();

        $queries = $this->captureQueries(
            fn () => $this->service()->autoAssign($ticket, TicketAssignmentService::SOURCE_CREATE)
        );

        // Gagal bila lockDivision() dihapus.
        $this->assertTrue(collect($queries)->contains(
            fn ($q) => str_contains($q['sql'], 'pg_advisory_xact_lock') && $q['bindings'] === [7310, $team->id]
        ), 'pg_advisory_xact_lock(7310, divisi) tidak dijalankan');
        $this->assertTrue($this->hasTicketRowLock($queries, $ticket->id));
    }

    public function test_change_pic_locks_row_and_uses_fresh_state(): void
    {
        [$ticket, , $lead, $sari, $andi] = $this->scenario();

        $queries = $this->captureQueries(
            fn () => $this->service()->changePic($ticket, $lead, $andi->id, 'Beban kerja', null)
        );
        $this->assertTrue($this->hasTicketRowLock($queries, $ticket->id));

        // Model basi (masih open, PIC sari) — di DB sudah ditutup orang lain.
        [$stale, , $lead2, , $andi2] = $this->scenario();
        Ticket::whereKey($stale->id)->update(['status' => 'closed']);
        try {
            $this->service()->changePic($stale, $lead2, $andi2->id, 'Beban kerja', null);
            $this->fail('changePic harus menolak tiket yang sudah ditutup di DB');
        } catch (\DomainException $e) {
            $this->assertSame('Tiket sudah ditutup.', $e->getMessage());
        }
        $this->assertSame(0, $stale->events()->count());

        // Model basi (PIC sari) — di DB PIC sudah andi.
        [$stale2, , $lead3, , $andi3] = $this->scenario();
        Ticket::whereKey($stale2->id)->update(['assigned_to' => $andi3->id]);
        try {
            $this->service()->changePic($stale2, $lead3, $andi3->id, 'Beban kerja', null);
            $this->fail('changePic harus membaca PIC terbaru');
        } catch (\DomainException $e) {
            $this->assertSame('Orang ini sudah menjadi PIC.', $e->getMessage());
        }
    }

    public function test_transfer_locks_row_and_records_fresh_previous_pic(): void
    {
        [$ticket, , $lead, $sari, $andi, $org] = $this->scenario();
        $target = $this->division($org, 'Divisi Jaringan');
        $this->member($target);

        // Model basi: PIC sari. Di DB PIC sudah diganti ke andi.
        Ticket::whereKey($ticket->id)->update(['assigned_to' => $andi->id]);

        $queries = $this->captureQueries(
            fn () => $this->service()->transfer($ticket, $lead, $target->id, 'Masalah jaringan')
        );

        $this->assertTrue($this->hasTicketRowLock($queries, $ticket->id));
        $ev = $ticket->events()->where('type', 'transferred')->firstOrFail();
        $this->assertSame($andi->id, (int) $ev->from_user_id);
    }
}
