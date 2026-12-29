<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterProduct;
use App\Models\Ticket;
use App\Notifications\TicketCreatedNotification;
use App\Services\Internal\InternalTargetMissing;
use App\Services\Internal\InternalTicketService;
use App\Services\NotificationRecipientService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;

/**
 * Menu "Tiket Internal": staf Viriya melaporkan bug produk milik Viriya ke
 * tim tujuan (RND). Customer ditolak oleh middleware route.
 */
class PortalInternalTicketController extends Controller
{
    public function __construct(
        private InternalTicketService $tickets,
        private TicketAccessService $access,
    ) {}

    public function options(Request $request)
    {
        $target = $this->tickets->target();

        return response()->json([
            'target_team' => $target ? ['id' => $target->id, 'name' => $target->name] : null,
            // Anggota tim tujuan (RND): halaman dibuka di tab "Ditugaskan ke saya".
            'is_target_member' => $target !== null
                && in_array((int) $target->id, $this->access->internalTeamIds($request->user()), true),
            'products'    => MasterProduct::query()
                ->where('is_internal_product', true)
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name']),
        ]);
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $scope = in_array($request->query('scope'), ['division', 'assigned'], true) ? $request->query('scope') : 'mine';
        $teamIds = $this->access->internalTeamIds($user);

        $q = Ticket::internal()
            ->with(['assignee:id,name', 'creator:id,name'])
            ->latest('updated_at');

        if ($scope === 'assigned') {
            $q->where('assigned_to', $user->id);
        } elseif ($scope === 'mine') {
            $q->where('created_by', $user->id);
        } elseif ((int) $user->master_role_id !== 1) {
            // Divisi saya: tiket buatan rekan satu Team Group, ditambah semua
            // tiket yang ditujukan ke tim saya (anggota tim tujuan / RND).
            $q->where(function ($w) use ($user, $teamIds) {
                $w->where('created_by', $user->id)
                    ->orWhereIn('team_group_id', $teamIds)
                    ->orWhereIn('created_by', function ($sub) use ($teamIds) {
                        $sub->select('user_id')->from('team_group_user')
                            ->whereIn('team_group_id', $teamIds ?: [0])
                            ->where('is_active', true);
                    });
            });
        }

        $page = $q->paginate(min(max((int) $request->query('per_page', 20), 1), 100));
        $products = MasterProduct::whereIn('id', collect($page->items())->pluck('master_product_id')->filter())
            ->pluck('name', 'id');
        $reporterTeams = \App\Support\ReporterTeams::forUsers(collect($page->items())->pluck('created_by')->filter()->all());

        return response()->json([
            'data' => collect($page->items())->map(fn (Ticket $t) => [
                'id'            => $t->id,
                'ticket_number' => $t->ticket_number,
                'subject'       => $t->subject,
                'product_name'  => $products[$t->master_product_id] ?? null,
                'assignee_name' => $t->assignee?->name,
                'reporter_name' => $t->creator?->name,
                'reporter_team' => $reporterTeams[(int) $t->created_by] ?? null,
                'status'        => $t->status,
                'priority'      => $t->priority,
                'updated_at'    => $t->updated_at,
            ]),
            'current_page' => $page->currentPage(),
            'last_page'    => $page->lastPage(),
            'total'        => $page->total(),
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'master_product_id' => ['required', 'integer'],
            'subject'           => ['required', 'string', 'max:255'],
            'description_html'  => ['required', 'string'],
            'priority'          => ['nullable', 'in:low,normal,high'],
            'upload_ids'        => ['nullable', 'array', 'max:5'],
            'upload_ids.*'      => ['integer'],
        ]);

        try {
            $ticket = $this->tickets->create($request->user(), $data);
        } catch (InternalTargetMissing $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $service = app(NotificationRecipientService::class);
        $recipients = $service->newTicketRecipients($ticket, $request->user());
        $service->logDispatch(TicketCreatedNotification::class, $ticket, $recipients, 'portal.internal-ticket.create');
        Notification::send($recipients, new TicketCreatedNotification($ticket));

        return response()->json(['id' => $ticket->id, 'ticket_number' => $ticket->ticket_number], 201);
    }
}
