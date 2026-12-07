<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\ReassignPlanner;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Tiket Saya (fitur 13 fase 2): tiket aktif yang dipegang user (PIC).
 *  - GET /api/portal/my-tickets
 *
 * Urutan: prioritas tertinggi, lalu yang paling lama menunggu. waiting_since =
 * pesan publik terakhir (atau tiket dibuat kalau belum ada); catatan internal
 * tidak dihitung.
 */
class PortalMyTicketsController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        if (!in_array((int) $user->master_role_id, [1, 2], true)) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $tickets = Ticket::query()
            ->where('assigned_to', $user->id)
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->with('organization:id,name')
            ->get(['id', 'ticket_number', 'subject', 'priority', 'status', 'created_at', 'organization_id']);

        $last = $this->lastPublicMessages($tickets->pluck('id')->all());

        $rows = $tickets->map(function (Ticket $t) use ($last) {
            $m = $last[$t->id] ?? null;
            $since = $m ? Carbon::parse($m->created_at) : $t->created_at;

            return [
                'id'               => $t->id,
                'ticket_number'    => $t->ticket_number,
                'subject'          => $t->subject,
                'priority'         => $t->priority,
                'status'           => $t->status,
                'organization'     => $t->organization?->name,
                'waiting_since'    => $since?->toISOString(),
                'last_public_from' => $m === null ? null : ((int) $m->master_role_id === 3 ? 'customer' : 'viriya'),
            ];
        })->sort(function (array $a, array $b) {
            return [ReassignPlanner::PRIORITY_RANK[$b['priority']] ?? 0, $a['waiting_since'], $a['id']]
                <=> [ReassignPlanner::PRIORITY_RANK[$a['priority']] ?? 0, $b['waiting_since'], $b['id']];
        })->values();

        return response()->json(['data' => $rows]);
    }

    /**
     * Pesan publik terakhir per tiket (waktu + peran pengirim).
     *
     * @param  array<int,int>  $ticketIds
     * @return array<int,object>
     */
    private function lastPublicMessages(array $ticketIds): array
    {
        if (empty($ticketIds)) {
            return [];
        }

        return DB::table('ticket_comments')
            ->join('users', 'users.id', '=', 'ticket_comments.user_id')
            ->whereIn('ticket_comments.ticket_id', $ticketIds)
            ->where(fn ($q) => $q->where('ticket_comments.is_internal', false)->orWhereNull('ticket_comments.is_internal'))
            ->orderBy('ticket_comments.ticket_id')
            ->orderByDesc('ticket_comments.created_at')
            ->orderByDesc('ticket_comments.id')
            ->get(['ticket_comments.ticket_id', 'ticket_comments.created_at', 'users.master_role_id'])
            ->unique('ticket_id')
            ->keyBy('ticket_id')
            ->all();
    }
}
