<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Support\Facades\DB;
use App\Notifications\TicketClosedNotification;
use App\Services\NotificationRecipientService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;

class TicketCloseController extends Controller
{
    // PATCH /api/tickets/{ticket}/close
    public function close(Request $request, Ticket $ticket)
    {
        // Role dijaga middleware master_role:viriyastaff,superadmin. Paket
        // penugasan: yang boleh menutup hanya PIC, Team Lead divisi, superadmin.
        $assignment = app(TicketAssignmentService::class);
        $as = $assignment->closeRole($request->user(), $ticket);
        if ($as === null) {
            return response()->json(['message' => TicketAssignmentService::CLOSE_FORBIDDEN], 403);
        }

        if ($assignment->isClosed($ticket)) {
            return response()->json([
                'ok' => true,
                'message' => 'Tiket ini sudah ditutup.',
                'data' => $ticket,
            ]);
        }

        DB::transaction(function () use ($ticket, $request, $as) {
            $ticket->status = 'closed';
            $ticket->closed_at = now(); // opsional, kalau kolom ada
            $ticket->closed_by = $request->user()->id; // siapa yang menutup
            $ticket->save();

            TicketEvent::record($ticket, TicketEvent::CLOSED, [
                'actor_id' => $request->user()->id,
                'meta'     => ['as' => $as],
            ]);
        });

        // === SEND EMAIL NOTIF: member tim yang di-attach ke org + creator ===
        $ticket->loadMissing(['creator', 'assignee:id,name,email']);
        $creator = $ticket->creator;

        $service = app(NotificationRecipientService::class);
        $recipients = $service
            ->getRecipientsForTicket($ticket) // broadcast org + team
            ->push($creator)           // creator
            ->push($ticket->assignee)  // handler/assigned_to (eksplisit)
            ->filter(fn ($u) => $u && !empty($u->email))
            ->unique('id')
            ->values();

        $service->logDispatch(TicketClosedNotification::class, $ticket, $recipients, 'ticket.close');
        Notification::send(
            $recipients,
            new TicketClosedNotification($ticket, auth()->user()->name ?? null)
        );

        return response()->json([
            'ok' => true,
            'message' => 'Ticket berhasil di-close.',
            'data' => $ticket,
        ]);
    }
}

