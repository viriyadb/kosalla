<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\UpdateTicketStatusRequest;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Support\Facades\DB;

class TicketStatusController extends Controller
{
    /**
     * PATCH /api/tickets/{ticket}/status
     *
     * Paket penugasan:
     * - menutup memakai aturan yang sama dengan TicketCloseController
     *   (PIC / Team Lead divisi / superadmin) dan tercatat di riwayat;
     * - dari closed ke status lain tercatat "dibuka kembali";
     * - team_group_id / assigned_to TIDAK lagi diubah di sini (penugasan hanya
     *   lewat Ganti PIC / Lempar agar riwayat utuh). Field tetap diterima.
     */
    public function update(UpdateTicketStatusRequest $request, Ticket $ticket, TicketAssignmentService $assignment)
    {
        $data = $request->validated();
        $user = $request->user();

        $wasClosed = $assignment->isClosed($ticket);
        $toClosed = $data['status'] === 'closed';

        $as = null;
        if ($toClosed && !$wasClosed) {
            $as = $assignment->closeRole($user, $ticket);
            if ($as === null) {
                return response()->json(['message' => TicketAssignmentService::CLOSE_FORBIDDEN], 403);
            }
        }

        DB::transaction(function () use ($ticket, $data, $user, $wasClosed, $toClosed, $as) {
            $ticket->update([
                'status' => $data['status'],
                'last_activity_at' => now(),
                'resolved_at' => in_array($data['status'], ['resolved','closed']) ? now() : null,
                'closed_at' => $toClosed ? now() : null,
                // sinkron dgn closed_at: terisi saat closed, di-null-kan saat reopen
                'closed_by' => $toClosed ? $user->id : null,
            ]);

            if ($toClosed && !$wasClosed) {
                TicketEvent::record($ticket, TicketEvent::CLOSED, [
                    'actor_id' => $user->id,
                    'meta'     => ['as' => $as],
                ]);
            } elseif (!$toClosed && $wasClosed) {
                TicketEvent::record($ticket, TicketEvent::REOPENED, ['actor_id' => $user->id]);
            }
        });

        return $ticket->load(['assignee','teamGroup']);
    }
}
