<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Services\Ai\AssistantContext;
use App\Services\Sla\SlaReportService;
use App\Services\TicketAccessService;
use App\Support\TicketStage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Ringkasan beranda portal (redesign "Lacak tiket", SPEC 2026-12-18 §6.2–6.3, §7).
 * Hanya data yang dibutuhkan tampilan; aturan akses sama dengan daftar tiket.
 */
class PortalHomeController extends Controller
{
    private const RUNNING_LIMIT = 5;

    private const URGENT_LIMIT = 6;

    public function customer(Request $request, AssistantContext $context): JsonResponse
    {
        $user = $request->user();
        $orgId = (int) $user->organization_id;

        $open = $this->openTickets(Ticket::query()->where('organization_id', $orgId));
        $running = $this->rows($open)->sortByDesc('last_activity_at')->values();
        $monthStart = Carbon::now('Asia/Jakarta')->startOfMonth()->utc();

        return response()->json([
            'first_name'                 => strtok((string) $user->name, ' ') ?: null,
            'running'                    => $running->take(self::RUNNING_LIMIT)->all(),
            'running_count'              => $running->count(),
            'done_this_month'            => Ticket::query()->where('organization_id', $orgId)->where('closed_at', '>=', $monthStart)->count(),
            'avg_first_response_minutes' => $this->avgFirstResponseMinutes(Ticket::query()->where('organization_id', $orgId)),
            'articles'                   => $this->articles($context->productIds($orgId)),
        ]);
    }

    /**
     * Beranda staf (§6.3): tiket aktif yang bisa dilihat staf (cakupan daftar Tickets staf),
     * "Paling mendesak" = lewat SLA → sisa waktu giliran Viriya tersingkat → lainnya.
     */
    public function staff(Request $request, TicketAccessService $access, SlaReportService $sla): JsonResponse
    {
        $user = $request->user();
        $scope = Ticket::query();
        $orgIds = $access->staffOrgIds($user);
        if ($orgIds !== null) {
            $scope->whereIn('organization_id', $orgIds);
        }

        $open = $this->openTickets((clone $scope)->with('organization:id,name'));
        $turns = $sla->runningTurns($open);
        $rows = $this->rows($open)->map(function (array $r) use ($open, $turns) {
            $r['organization'] = $open->firstWhere('id', $r['id'])?->organization?->name;
            $r['sla'] = $turns[$r['id']] ?? null;

            return $r;
        });

        $rank = function (array $r): array {
            $s = $r['sla'];
            if ($s && $s['late'] && $s['side'] === 'viriya') {
                return [0, $s['minutes_left']];
            }
            if ($s && $s['side'] === 'viriya') {
                return [1, $s['minutes_left'] ?? PHP_INT_MAX];
            }

            return [2, -strtotime($r['last_activity_at'])];
        };
        $urgent = $rows->sort(fn ($a, $b) => $rank($a) <=> $rank($b))->values();
        $weekStart = Carbon::now('Asia/Jakarta')->startOfWeek()->utc();

        return response()->json([
            'first_name'                 => strtok((string) $user->name, ' ') ?: null,
            'urgent'                     => $urgent->take(self::URGENT_LIMIT)->all(),
            'waiting_count'              => $rows->filter(fn ($r) => ($r['sla']['side'] ?? null) === 'viriya')->count(),
            'late_count'                 => $rows->filter(fn ($r) => ($r['sla']['side'] ?? null) === 'viriya' && $r['sla']['late'])->count(),
            'open_count'                 => $rows->count(),
            'closed_this_week'           => (clone $scope)->where('closed_at', '>=', $weekStart)->count(),
            'avg_first_response_minutes' => $this->avgFirstResponseMinutes(clone $scope),
            'target_minutes'             => SlaSetting::current()->targetMinutes('viriya'),
        ]);
    }

    /** Tiket belum selesai dari query dasar. */
    private function openTickets(Builder $query)
    {
        return $query
            ->whereNull('closed_at')
            ->whereNotIn(DB::raw('lower(status)'), TicketStage::CLOSED)
            ->get(['id', 'ticket_number', 'subject', 'status', 'closed_at', 'assigned_to', 'created_at', 'updated_at', 'organization_id']);
    }

    /** Baris tiket untuk beranda: tahap + siapa yang terakhir bergerak. */
    private function rows($tickets)
    {
        $ids = $tickets->pluck('id')->all();
        $last = $this->lastPublicMessages($ids);
        $staffReplied = $this->ticketsWithStaffReply($ids);

        return $tickets->map(function (Ticket $t) use ($last, $staffReplied) {
            $m = $last[$t->id] ?? null;

            return [
                'id'               => $t->id,
                'ticket_number'    => $t->ticket_number,
                'subject'          => $t->subject,
                'stage'            => TicketStage::of((string) $t->status, $t->closed_at, $t->assigned_to ? (int) $t->assigned_to : null, isset($staffReplied[$t->id])),
                'last_actor_name'  => $m?->name,
                'last_actor_side'  => $m === null ? null : ((int) $m->master_role_id === 3 ? 'customer' : 'viriya'),
                'last_activity_at' => Carbon::parse($m?->created_at ?? $t->created_at)->toISOString(),
            ];
        });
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

    /** Rata-rata menit sampai balasan publik pertama staf, tiket dibuat 30 hari terakhir. */
    private function avgFirstResponseMinutes(Builder $ticketQuery): ?int
    {
        $tickets = $ticketQuery->where('created_at', '>=', now()->subDays(30))->get(['id', 'created_at']);
        if ($tickets->isEmpty()) {
            return null;
        }
        $first = DB::table('ticket_comments as c')
            ->join('users as u', 'u.id', '=', 'c.user_id')
            ->whereIn('c.ticket_id', $tickets->pluck('id'))
            ->where(fn ($q) => $q->where('c.is_internal', false)->orWhereNull('c.is_internal'))
            ->whereIn('u.master_role_id', [1, 2])
            ->groupBy('c.ticket_id')
            ->selectRaw('c.ticket_id, MIN(c.created_at) AS first_at')
            ->pluck('first_at', 'ticket_id');
        $minutes = $tickets
            ->filter(fn ($t) => isset($first[$t->id]))
            ->map(fn ($t) => Carbon::parse($t->created_at)->diffInMinutes(Carbon::parse($first[$t->id])));

        return $minutes->isEmpty() ? null : (int) round($minutes->avg());
    }

    /** 3 artikel KB terbit untuk produk organisasi. */
    private function articles(array $productIds): array
    {
        if ($productIds === []) {
            return [];
        }

        return DB::table('kb_articles')
            ->where('status', 'published')
            ->whereIn('product_id', $productIds)
            ->orderByDesc('published_at')->orderByDesc('id')
            ->limit(3)
            ->get(['id', 'title', 'slug'])
            ->map(fn ($a) => ['id' => (int) $a->id, 'title' => $a->title, 'slug' => $a->slug])
            ->all();
    }
}
