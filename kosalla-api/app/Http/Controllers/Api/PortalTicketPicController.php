<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\ChangeTicketPicRequest;
use App\Models\Ticket;
use App\Services\Assignment\PicChangeNotifier;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;

/**
 * Ganti PIC oleh Team Lead divisi (fitur 9 fase 2).
 *  - GET   /api/portal/tickets/{ticket}/pic-candidates
 *  - PATCH /api/portal/tickets/{ticket}/pic   { user_id, reason, note? }
 */
class PortalTicketPicController extends Controller
{
    private const FORBIDDEN = TicketAssignmentService::CHANGE_FORBIDDEN;

    public function __construct(
        private TicketAssignmentService $assignment,
        private TicketAccessService $access,
        private PicPicker $picker,
        private PicChangeNotifier $notifier,
    ) {}

    public function candidates(Request $request, Ticket $ticket)
    {
        $user = $request->user();

        if (!$this->access->canView($user, $ticket) || !$this->assignment->mayChangePic($user, $ticket)) {
            return response()->json(['message' => self::FORBIDDEN], 403);
        }

        // Biasanya satu divisi. Tiket belum terdistribusi: gabungan anggota tim
        // yang dipimpin user di organisasi tiket (tanpa duplikat).
        $teamIds = $this->assignment->picTeamIds($user, $ticket);
        $current = (int) $ticket->assigned_to;

        $rows = array_map(
            fn ($c) => $c + ['is_current' => $c['user_id'] === $current],
            $this->picker->candidatesInTeams($teamIds)
        );

        return response()->json(['data' => $rows]);
    }

    public function update(ChangeTicketPicRequest $request, Ticket $ticket)
    {
        $user = $request->user();

        if (!$this->access->canView($user, $ticket) || !$this->assignment->mayChangePic($user, $ticket)) {
            return response()->json(['message' => self::FORBIDDEN], 403);
        }

        $data = $request->validated();

        try {
            $old = $this->assignment->changePic(
                $ticket,
                $user,
                (int) $data['user_id'],
                $data['reason'],
                $data['note'] ?? null,
            );
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $this->notifier->notify($ticket->fresh(), $user, $old, $data['reason'], $data['note'] ?? null);

        $fresh = $ticket->fresh()->load(['assignee:id,name,email']);
        $payload = $fresh->toArray();
        $payload['assignment'] = $this->assignment->summary($fresh);

        return response()->json(['message' => 'PIC diganti', 'data' => $payload]);
    }
}
