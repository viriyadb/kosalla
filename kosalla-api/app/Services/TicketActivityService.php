<?php

namespace App\Services;

use App\Models\Ticket;
use App\Support\TicketStage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Tahap 3 langkah + siapa yang terakhir bergerak per tiket (redesign "Lacak tiket",
 * SPEC 2026-12-18 §5). Dipakai beranda dan daftar tiket.
 */
class TicketActivityService
{
    /** Batasi query ke tahap 'berjalan' / 'selesai'; nilai lain diabaikan. */
    public static function whereStage(Builder $query, ?string $stage): Builder
    {
        $closed = fn ($q) => $q->whereNotNull('closed_at')->orWhereIn(DB::raw('lower(status)'), TicketStage::CLOSED);

        return match ($stage) {
            'selesai'  => $query->where($closed),
            'berjalan' => $query->whereNot($closed),
            default    => $query,
        };
    }

    /**
     * @param  iterable<Ticket>  $tickets
     * @return array<int, array{stage:string,last_actor_name:?string,last_actor_side:?string,last_activity_at:string}>
     */
    public function describe(iterable $tickets): array
    {
        $tickets = collect($tickets);
        $ids = $tickets->pluck('id')->all();
        $last = $this->lastPublicMessages($ids);
        $staffReplied = $this->ticketsWithStaffReply($ids);
        $out = [];

        foreach ($tickets as $t) {
            $m = $last[$t->id] ?? null;
            $out[$t->id] = [
                'stage'            => TicketStage::of((string) $t->status, $t->closed_at, $t->assigned_to ? (int) $t->assigned_to : null, isset($staffReplied[$t->id])),
                'last_actor_name'  => $m?->name,
                'last_actor_side'  => $m === null ? null : ((int) $m->master_role_id === 3 ? 'customer' : 'viriya'),
                'last_activity_at' => Carbon::parse($m?->created_at ?? $t->created_at)->toISOString(),
            ];
        }

        return $out;
    }

    /** Pesan publik terakhir per tiket beserta pengirim. @return array<int,object> */
    private function lastPublicMessages(array $ticketIds): array
    {
        if ($ticketIds === []) {
            return [];
        }

        return DB::table('ticket_comments as c')
            ->join('users as u', 'u.id', '=', 'c.user_id')
            ->whereIn('c.ticket_id', $ticketIds)
            ->where(fn ($q) => $q->where('c.is_internal', false)->orWhereNull('c.is_internal'))
            ->orderBy('c.ticket_id')->orderByDesc('c.created_at')->orderByDesc('c.id')
            ->get(['c.ticket_id', 'c.created_at', 'u.name', 'u.master_role_id'])
            ->unique('ticket_id')
            ->keyBy('ticket_id')
            ->all();
    }

    /** @return array<int,true> tiket yang sudah dibalas staf Viriya secara publik */
    private function ticketsWithStaffReply(array $ticketIds): array
    {
        if ($ticketIds === []) {
            return [];
        }

        return DB::table('ticket_comments as c')
            ->join('users as u', 'u.id', '=', 'c.user_id')
            ->whereIn('c.ticket_id', $ticketIds)
            ->where(fn ($q) => $q->where('c.is_internal', false)->orWhereNull('c.is_internal'))
            ->whereIn('u.master_role_id', [1, 2])
            ->distinct()
            ->pluck('c.ticket_id')
            ->mapWithKeys(fn ($id) => [(int) $id => true])
            ->all();
    }
}
