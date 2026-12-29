<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\ReassignPlanner;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Tiket Saya (fitur 13 fase 2): tiket aktif yang dipegang user (PIC), plus
 * `mentioned` = tiket tempat user disebut di catatan internal (fitur 14).
 *  - GET /api/portal/my-tickets
 *
 * Urutan: prioritas tertinggi, lalu yang paling lama menunggu. waiting_since =
 * pesan publik terakhir (atau tiket dibuat kalau belum ada); catatan internal
 * tidak dihitung.
 */
class PortalMyTicketsController extends Controller
{
    private const COLUMNS = ['id', 'ticket_number', 'subject', 'priority', 'status', 'created_at', 'organization_id', 'assigned_to', 'is_internal'];

    public function index(Request $request)
    {
        $user = $request->user();
        if (!in_array((int) $user->master_role_id, [1, 2], true)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        // Termasuk tiket internal (ke RND) yang saya pegang, diberi penanda di baris.
        $held = Ticket::withoutGlobalScope(\App\Models\Scopes\ExcludeInternalTickets::class)
            ->where('assigned_to', $user->id)
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->with('organization:id,name')
            ->get(self::COLUMNS);

        // Disebut di tiket (fitur 14): tiket belum closed tempat user disebut,
        // selain yang ia pegang. "Disebut oleh" = penyebut terbaru.
        $latestMention = DB::table('ticket_mentions')
            ->leftJoin('users', 'users.id', '=', 'ticket_mentions.mentioned_by')
            ->where('ticket_mentions.user_id', $user->id)
            ->orderBy('ticket_mentions.ticket_id')
            ->orderByDesc('ticket_mentions.created_at')
            ->orderByDesc('ticket_mentions.id')
            ->get(['ticket_mentions.ticket_id', 'ticket_mentions.created_at', 'users.name'])
            ->unique('ticket_id')
            ->keyBy('ticket_id');

        // Revisi B2: sudah menanggapi (balasan / catatan apa pun) setelah sebutan
        // terbaru → tiket keluar dari "Disebut". Disebut lagi → muncul lagi.
        if ($latestMention->isNotEmpty()) {
            $myLastComment = DB::table('ticket_comments')
                ->where('user_id', $user->id)
                ->whereIn('ticket_id', $latestMention->keys())
                ->groupBy('ticket_id')
                ->selectRaw('ticket_id, MAX(created_at) AS last_at')
                ->pluck('last_at', 'ticket_id');
            $latestMention = $latestMention->reject(
                fn ($m, $ticketId) => isset($myLastComment[$ticketId])
                    && Carbon::parse($myLastComment[$ticketId])->gte(Carbon::parse($m->created_at))
            );
        }

        $mentioned = $latestMention->isEmpty() ? collect() : Ticket::query()
            ->whereIn('id', $latestMention->keys())
            ->where(fn ($q) => $q->whereNull('assigned_to')->orWhere('assigned_to', '!=', $user->id))
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->with('organization:id,name')
            ->get(array_merge(self::COLUMNS, ['project_id']))
            // Disebut tidak memberi akses: tiket yang kini tidak boleh dilihat
            // (mis. tim dilepas dari organisasinya) tidak ditampilkan.
            ->filter(fn (Ticket $t) => app(\App\Services\TicketAccessService::class)->canView($user, $t))
            ->values();

        $last = $this->lastPublicMessages($held->merge($mentioned)->pluck('id')->unique()->values()->all());
        // Redesign portal: giliran SLA berjalan per tiket (tiket internal tanpa SLA).
        $this->sla = app(\App\Services\Sla\SlaReportService::class)
            ->runningTurns($held->merge($mentioned)->reject(fn (Ticket $t) => $t->is_internal)->unique('id'));

        return response()->json([
            'data'      => $this->rows($held, $last),
            'mentioned' => $this->rows($mentioned, $last, function (Ticket $t) use ($latestMention) {
                $m = $latestMention[$t->id];

                return [
                    'mentioned_by' => $m->name,
                    'mentioned_at' => Carbon::parse($m->created_at)->toISOString(),
                ];
            }),
            // Revisi B6: kartu "Menunggu distribusi" untuk PM (null = bukan PM).
            'awaiting_distribution' => app(\App\Services\Assignment\PmReminderService::class)->awaiting($user),
        ]);
    }

    /**
     * Baris tabel Tiket Saya, urut prioritas lalu paling lama menunggu.
     *
     * @param  Collection<int,Ticket>  $tickets
     * @param  array<int,object>  $last
     */
    /** @var array<int, array{side:string,minutes_left:?int,late:bool}> */
    private array $sla = [];

    private function rows(Collection $tickets, array $last, ?callable $extra = null): Collection
    {
        return $tickets->map(function (Ticket $t) use ($last, $extra) {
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
                'is_internal'      => (bool) $t->is_internal,
                'sla'              => $t->is_internal ? null : ($this->sla[$t->id] ?? null),
            ] + ($extra ? $extra($t) : []);
        })->sort(function (array $a, array $b) {
            return [ReassignPlanner::PRIORITY_RANK[$b['priority']] ?? 0, $a['waiting_since'], $a['id']]
                <=> [ReassignPlanner::PRIORITY_RANK[$a['priority']] ?? 0, $b['waiting_since'], $b['id']];
        })->values();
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
