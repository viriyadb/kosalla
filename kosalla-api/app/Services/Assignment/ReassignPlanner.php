<?php

namespace App\Services\Assignment;

use App\Models\Ticket;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Rencana "Alihkan tiket aktif" (fitur 10 fase 2). Hanya menghitung, tidak menulis.
 *
 * auto: tiket diurut prioritas tertinggi lalu paling lama dibuat; tiap tiket ke
 * anggota tersedia dengan beban paling ringan (dihitung ulang setelah tiap
 * tiket), seri → paling lama tidak dapat tiket, lalu id (sama dengan PicPicker).
 * one : semua tiket ke satu anggota tersedia.
 */
class ReassignPlanner
{
    public const PRIORITY_RANK = ['high' => 3, 'normal' => 2, 'low' => 1];

    public function __construct(private PicPicker $picker) {}

    /**
     * @param  Collection<int,Ticket>  $tickets
     * @return array<int, array<string,mixed>>
     */
    public function plan(int $teamId, int $fromUserId, Collection $tickets, string $mode, ?int $toUserId): array
    {
        $pool = array_values(array_filter(
            $this->picker->candidates($teamId),
            fn ($c) => $c['available'] && $c['user_id'] !== $fromUserId
        ));

        if (empty($pool)) {
            throw new \DomainException('Tidak ada anggota lain yang tersedia di divisi ini.');
        }

        if ($mode === 'one') {
            $target = collect($pool)->firstWhere('user_id', $toUserId);
            if ($target === null) {
                throw new \DomainException('Tujuan harus anggota divisi ini yang tersedia.');
            }
        }

        $ordered = $tickets->sort(function (Ticket $a, Ticket $b) {
            return [self::PRIORITY_RANK[$b->priority] ?? 0, $a->created_at, $a->id]
                <=> [self::PRIORITY_RANK[$a->priority] ?? 0, $b->created_at, $b->id];
        })->values();

        $now = Carbon::now()->toISOString();
        $plan = [];

        foreach ($ordered as $ticket) {
            if ($mode === 'one') {
                $i = array_search($toUserId, array_column($pool, 'user_id'), true);
            } else {
                usort($pool, fn ($a, $b) => [$a['active_count'], $a['last_assigned_at'] !== null, $a['last_assigned_at'] ?? '', $a['user_id']]
                    <=> [$b['active_count'], $b['last_assigned_at'] !== null, $b['last_assigned_at'] ?? '', $b['user_id']]);
                $i = 0;
            }

            $pool[$i]['active_count']++;
            $pool[$i]['last_assigned_at'] = $now;

            $plan[] = [
                'ticket_id'       => $ticket->id,
                'ticket_number'   => $ticket->ticket_number,
                'subject'         => $ticket->subject,
                'priority'        => $ticket->priority,
                'to_user_id'      => $pool[$i]['user_id'],
                'to_name'         => $pool[$i]['name'],
                'to_active_after' => $pool[$i]['active_count'],
            ];
        }

        return $plan;
    }
}
