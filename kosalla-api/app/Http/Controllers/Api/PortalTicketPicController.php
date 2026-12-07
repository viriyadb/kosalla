<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\ChangeTicketPicRequest;
use App\Models\Ticket;
use App\Models\User;
use App\Notifications\TicketAssignedNotification;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\NotificationRecipientService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;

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

        $this->notify($ticket->fresh(), $user, $old, $data);

        $fresh = $ticket->fresh()->load(['assignee:id,name,email']);
        $payload = $fresh->toArray();
        $payload['assignment'] = $this->assignment->summary($fresh);

        return response()->json(['message' => 'PIC diganti', 'data' => $payload]);
    }

    private function notify(Ticket $ticket, User $actor, ?User $old, array $data): void
    {
        $new = User::find($ticket->assigned_to);
        $reason = implode(' · ', array_filter([$data['reason'], isset($data['note']) ? trim((string) $data['note']) : null]));
        $service = app(NotificationRecipientService::class);

        if ($new && !empty($new->email)) {
            $service->logDispatch(TicketAssignedNotification::class, $ticket, collect([$new]), 'ticket.pic.change.new');
            Notification::send($new, new TicketAssignedNotification($ticket, 'new', $actor->name, $reason));
        }

        if ($old && !empty($old->email) && $old->id !== $new?->id) {
            $service->logDispatch(TicketAssignedNotification::class, $ticket, collect([$old]), 'ticket.pic.change.old');
            Notification::send($old, new TicketAssignedNotification($ticket, 'old', $actor->name, $reason, $new?->name));
        }
    }
}
