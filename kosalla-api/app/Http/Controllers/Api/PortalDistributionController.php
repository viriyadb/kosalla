<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Notifications\TicketAssignedNotification;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\NotificationRecipientService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;

/**
 * Distribusi Tiket oleh PM (fitur 12 fase 2).
 *  - GET  /api/portal/distribution?done_days=7  (riwayat; bawaan hari ini)
 *  - POST /api/portal/tickets/{ticket}/distribute  { team_group_id }
 */
class PortalDistributionController extends Controller
{
    public const FORBIDDEN = 'Hanya PM proyek ini yang boleh mendistribusikan tiketnya.';

    public function __construct(private TicketAssignmentService $assignment) {}

    public function index(Request $request)
    {
        $days = (int) ($request->validate(['done_days' => ['nullable', 'integer', 'min:1', 'max:366']])['done_days'] ?? 1);
        $user = $request->user();
        $projects = Project::with('teamGroups:id,name')->where('pm_user_id', $user->id)->get()->keyBy('id');

        $waiting = $projects->isEmpty() ? collect() : Ticket::query()
            ->whereIn('project_id', $projects->keys())
            ->whereNull('team_group_id')
            ->whereNull('assigned_to')
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->with(['organization:id,name', 'inventoryItem:id,name'])
            ->orderBy('created_at')
            ->get(['id', 'ticket_number', 'subject', 'priority', 'created_at', 'organization_id', 'project_id', 'inventory_item_id']);

        // Hari kalender Jakarta: 1 = hari ini, 7 = hari ini dan 6 hari sebelumnya.
        $today = Carbon::now('Asia/Jakarta')->startOfDay()->utc();
        $since = $today->copy()->subDays($days - 1);
        $done = TicketEvent::query()
            ->where('type', TicketEvent::DISTRIBUTED)
            ->where('actor_id', $user->id)
            ->where('created_at', '>=', $since)
            ->whereIn('ticket_id', Ticket::whereIn('project_id', $projects->keys())->select('id'))
            ->orderByDesc('id')
            ->get();
        $tickets = Ticket::whereIn('id', $done->pluck('ticket_id'))
            ->with('organization:id,name')
            ->get(['id', 'ticket_number', 'subject', 'assigned_to', 'priority', 'organization_id', 'project_id'])->keyBy('id');
        $teams = TeamGroup::whereIn('id', $done->pluck('to_team_group_id'))->pluck('name', 'id');
        $pics = User::whereIn('id', $tickets->pluck('assigned_to')->filter())->pluck('name', 'id');

        $doneRow = fn (TicketEvent $e) => [
            'ticket_id'      => (int) $e->ticket_id,
            'ticket_number'  => $tickets[$e->ticket_id]->ticket_number ?? null,
            'subject'        => $tickets[$e->ticket_id]->subject ?? null,
            'priority'       => $tickets[$e->ticket_id]->priority ?? null,
            'organization'   => $tickets[$e->ticket_id]->organization?->name ?? null,
            'project'        => isset($tickets[$e->ticket_id]) ? $projects[$tickets[$e->ticket_id]->project_id]->name : null,
            'team'           => $teams[$e->to_team_group_id] ?? null,
            'pic'            => isset($tickets[$e->ticket_id]) ? ($pics[$tickets[$e->ticket_id]->assigned_to] ?? null) : null,
            'distributed_at' => $e->created_at?->toISOString(),
        ];

        return response()->json(['data' => [
            // Kartu "Proyek Anda": proyek aktif yang PM-nya user ini.
            'project_count' => $projects->where('is_active', true)->count(),
            'waiting' => $waiting->map(fn (Ticket $t) => [
                'id'            => $t->id,
                'ticket_number' => $t->ticket_number,
                'subject'       => $t->subject,
                'priority'      => $t->priority,
                'created_at'    => $t->created_at?->toISOString(),
                'organization'  => $t->organization?->name,
                'project'       => $projects[$t->project_id]->name,
                'team_groups'   => $projects[$t->project_id]->teamGroups->sortBy('name')->map(fn ($g) => ['id' => $g->id, 'name' => $g->name])->values(),
                // Pilihan "Sesuai produk": divisi produk tiket (untuk masalah di luar proyek).
                'product_name'  => $t->inventoryItem?->name,
                'product_team'  => ($pt = $this->assignment->productTeamId($t))
                    ? ['id' => $pt, 'name' => TeamGroup::whereKey($pt)->value('name')]
                    : null,
            ])->values(),
            'done_today' => $done->filter(fn (TicketEvent $e) => $e->created_at >= $today)->map($doneRow)->values(),
            'done'       => $done->map($doneRow)->values(),
        ]]);
    }

    public function distribute(Request $request, Ticket $ticket)
    {
        $data = $request->validate(['team_group_id' => ['required', 'integer']], ['team_group_id.required' => 'Pilih divisi dulu.']);
        $user = $request->user();

        $isPm = $ticket->project_id && DB::table('projects')->where('id', $ticket->project_id)->where('pm_user_id', $user->id)->exists();
        if (!$isPm) {
            return response()->json(['message' => self::FORBIDDEN], 403);
        }

        try {
            $result = $this->assignment->distributeByPm($ticket, $user, (int) $data['team_group_id']);
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $fresh = $ticket->fresh();
        $pic = $fresh->assigned_to ? User::find($fresh->assigned_to) : null;
        if ($pic && !empty($pic->email)) {
            app(NotificationRecipientService::class)->logDispatch(TicketAssignedNotification::class, $fresh, collect([$pic]), 'ticket.pm.distribute');
            Notification::send($pic, new TicketAssignedNotification($fresh, 'new', $user->name, 'Didistribusikan PM'));
        }

        return response()->json([
            'message' => 'Tiket didistribusikan',
            'data'    => [
                'ticket_id' => $fresh->id,
                'team'      => TeamGroup::find($fresh->team_group_id, ['id', 'name']),
                'pic'       => $pic ? ['id' => $pic->id, 'name' => $pic->name] : null,
                'note'      => $result?->note,
            ],
        ]);
    }
}
