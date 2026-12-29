<?php

namespace App\Services\Sla;

use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Penilaian SLA dua arah (fitur 18 fase 2). Dihitung dari pesan setiap kali
 * diminta (tidak disimpan), jadi target baru berlaku ke belakang.
 */
class SlaReportService
{
    public function __construct(private SlaTurnService $turns) {}

    /** Superadmin dan CEO (fitur 15). */
    public function canSee(User $user): bool
    {
        return (int) $user->master_role_id === 1 || $user->isCeo();
    }

    /**
     * Giliran yang sedang berjalan per tiket (redesign portal: kolom SLA di daftar staf).
     * minutes_left = target − lama berjalan (negatif = lewat); null untuk "Dikerjakan Viriya".
     *
     * @param  iterable<Ticket>  $tickets
     * @return array<int, array{side:string,minutes_left:?int,late:bool}>
     */
    public function runningTurns(iterable $tickets, ?Carbon $now = null): array
    {
        $tickets = collect($tickets);
        $set = SlaSetting::current();
        $now ??= now();
        $msgs = $this->messages($tickets->pluck('id')->all());
        $out = [];

        foreach ($tickets as $t) {
            $turns = $this->turns->turns($t->created_at, $this->closedAt($t), $msgs[$t->id] ?? [], $set, $now);
            $last = end($turns);
            if (!$last || !$last['running']) {
                continue;
            }
            $out[$t->id] = [
                'side'         => $last['side'],
                'minutes_left' => $last['target_minutes'] === null ? null : $last['target_minutes'] - $last['minutes'],
                'late'         => $last['status'] === 'late',
            ];
        }

        return $out;
    }

    /**
     * Tiket dinilai dari jam pengerjaan: sudah ditutup, bukan internal, dan jamnya diisi.
     * Selama masih terbuka, jam hanya tersimpan dan SLA tetap berjalan per giliran.
     */
    public function usesWorkHours(Ticket $t): bool
    {
        return $t->work_minutes !== null && !$t->is_internal && $this->closedAt($t) !== null;
    }

    /**
     * Giliran satu tiket. Bila dinilai dari jam pengerjaan: giliran manual di urutan
     * pertama, giliran aslinya tetap ikut tetapi tidak dinilai (replaced).
     */
    public function ticketTurns(Ticket $ticket, ?SlaSetting $set = null, ?Carbon $now = null): array
    {
        $set ??= SlaSetting::current();
        $msgs = $this->messages([$ticket->id])[$ticket->id] ?? [];

        $turns = $this->turns->turns($ticket->created_at, $this->closedAt($ticket), $msgs, $set, $now ?? now());
        if (!$this->usesWorkHours($ticket)) {
            return $turns;
        }

        return [
            $this->workHoursTurn($ticket, $set),
            ...array_map(fn ($turn) => ['status' => 'not_scored', 'replaced' => true] + $turn, $turns),
        ];
    }

    /**
     * Per organisasi: giliran yang selesai di rentang $days hari terakhir (null = semua),
     * plus giliran berjalan yang sudah lewat target. Tiket yang dinilai dari jam
     * pengerjaan hanya menyumbang satu giliran Viriya, pada waktu tutupnya.
     *
     * @return array<int, array<string,mixed>>
     */
    public function assessment(?int $days = 30): array
    {
        $set = SlaSetting::current();
        $now = now();
        $from = $days === null ? null : $now->copy()->subDays($days);

        $tickets = Ticket::query()
            ->where('created_at', '<=', $now)
            ->when($from, fn ($qq) => $qq->where(fn ($q) => $q->whereNull('closed_at')->orWhere('closed_at', '>=', $from)))
            ->with('organization:id,name')
            ->get(['id', 'organization_id', 'created_at', 'updated_at', 'closed_at', 'status', 'is_internal', 'work_minutes']);

        $msgs = $this->messages($tickets->pluck('id')->all());
        $byOrg = [];

        foreach ($tickets as $t) {
            $turns = $this->usesWorkHours($t)
                ? [$this->workHoursTurn($t, $set)]
                : $this->turns->turns($t->created_at, $this->closedAt($t), $msgs[$t->id] ?? [], $set, $now);
            foreach ($turns as $turn) {
                if (!in_array($turn['side'], ['viriya', 'customer'], true) || !in_array($turn['status'], ['on_time', 'late'], true)) {
                    continue;
                }
                $endedInRange = !$turn['running'] && ($from === null || Carbon::parse($turn['end'])->greaterThanOrEqualTo($from));
                if (!$endedInRange && !$turn['running']) {
                    continue;
                }
                $byOrg[(int) $t->organization_id][$turn['side']][] = $turn;
            }
            $byOrg[(int) $t->organization_id]['name'] ??= $t->organization?->name ?? "Organisasi #{$t->organization_id}";
        }

        // Organisasi aktif tanpa tiket tetap tampil, supaya bisa dipilih di filter.
        foreach (\App\Models\Organization::where('is_active', true)->get(['id', 'name']) as $o) {
            $byOrg[(int) $o->id]['name'] ??= $o->name;
        }

        return collect($byOrg)
            ->map(fn ($sides, $id) => [
                'organization_id' => $id,
                'organization'    => $sides['name'],
                'viriya'          => $this->summary($sides['viriya'] ?? []),
                'customer'        => $this->summary($sides['customer'] ?? []),
            ])
            ->sortBy('organization', SORT_NATURAL | SORT_FLAG_CASE)
            ->values()->all();
    }

    /**
     * Tiket open yang giliran berjalannya sudah lewat target.
     *
     * @return array<int, array<string,mixed>>
     */
    public function overdue(): array
    {
        $set = SlaSetting::current();
        $now = now();

        $tickets = Ticket::query()
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->whereNull('closed_at')
            ->with('organization:id,name')
            ->get(['id', 'ticket_number', 'subject', 'organization_id', 'created_at', 'closed_at', 'status', 'assigned_to']);

        $msgs = $this->messages($tickets->pluck('id')->all());
        $rows = [];

        foreach ($tickets as $t) {
            $turns = $this->turns->turns($t->created_at, null, $msgs[$t->id] ?? [], $set, $now);
            $last = end($turns);
            if ($last && $last['running'] && $last['status'] === 'late') {
                $rows[] = [
                    'ticket_id'      => $t->id,
                    'ticket_number'  => $t->ticket_number,
                    'subject'        => $t->subject,
                    'organization_id' => (int) $t->organization_id,
                    'organization'   => $t->organization?->name,
                    'side'           => $last['side'],
                    'since'          => $last['start'],
                    'minutes'        => $last['minutes'],
                    'target_minutes' => $last['target_minutes'],
                ];
            }
        }

        usort($rows, fn ($a, $b) => ($b['minutes'] / max(1, $b['target_minutes'])) <=> ($a['minutes'] / max(1, $a['target_minutes'])));

        return $rows;
    }

    /** Satu giliran Viriya dari jam pengerjaan, apa adanya (tidak dipotong jam kerja). */
    private function workHoursTurn(Ticket $t, SlaSetting $set): array
    {
        $closedAt = $this->closedAt($t)->toISOString();
        $target = $set->targetMinutes('viriya');

        return [
            'side'           => 'viriya',
            'start'          => $closedAt,
            'end'            => $closedAt,
            'running'        => false,
            'minutes'        => $t->work_minutes,
            'target_minutes' => $target,
            'status'         => $t->work_minutes <= $target ? 'on_time' : 'late',
            'manual'         => true,
        ];
    }

    private function summary(array $turns): array
    {
        $n = count($turns);
        $ok = count(array_filter($turns, fn ($t) => $t['status'] === 'on_time'));

        return [
            'turns'       => $n,
            'on_time'     => $ok,
            'pct'         => $n ? (int) round($ok / $n * 100) : null,
            'avg_minutes' => $n ? (int) round(array_sum(array_column($turns, 'minutes')) / $n) : null,
            // Banyaknya giliran yang berasal dari jam pengerjaan.
            'manual'      => count(array_filter($turns, fn ($t) => $t['manual'] ?? false)),
        ];
    }

    private function closedAt(Ticket $t): ?Carbon
    {
        if ($t->closed_at) {
            return Carbon::parse($t->closed_at);
        }

        return in_array(strtolower((string) $t->status), PicPicker::CLOSED_STATUSES, true) ? Carbon::parse($t->updated_at ?? now()) : null;
    }

    /**
     * Pesan publik per tiket: side customer (master_role 3) / staff, + tanda sla_hold.
     *
     * @param  array<int,int>  $ticketIds
     * @return array<int, array<int, array{at: Carbon, side: string, hold: bool}>>
     */
    /**
     * Pesan publik per tiket untuk SlaTurnService (dipakai juga pengingat B3).
     *
     * @param  array<int,int>  $ticketIds
     * @return array<int, list<array{at: Carbon, side: string, hold: bool}>>
     */
    public function messages(array $ticketIds): array
    {
        if (empty($ticketIds)) {
            return [];
        }

        $out = [];
        foreach (array_chunk($ticketIds, 1000) as $chunk) {
            DB::table('ticket_comments')
                ->join('users', 'users.id', '=', 'ticket_comments.user_id')
                ->whereIn('ticket_comments.ticket_id', $chunk)
                ->where(fn ($q) => $q->where('ticket_comments.is_internal', false)->orWhereNull('ticket_comments.is_internal'))
                ->orderBy('ticket_comments.created_at')
                ->orderBy('ticket_comments.id')
                ->get(['ticket_comments.ticket_id', 'ticket_comments.created_at', 'ticket_comments.sla_hold', 'users.master_role_id'])
                ->each(function ($r) use (&$out) {
                    $out[$r->ticket_id][] = [
                        'at'   => Carbon::parse($r->created_at),
                        'side' => (int) $r->master_role_id === 3 ? 'customer' : 'staff',
                        'hold' => (bool) $r->sla_hold,
                    ];
                });
        }

        return $out;
    }
}
