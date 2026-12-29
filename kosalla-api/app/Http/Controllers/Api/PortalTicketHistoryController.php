<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\TicketAccessService;
use App\Services\TicketHistoryService;
use Illuminate\Http\Request;

/**
 * Riwayat tiket (fitur 11 fase 2).
 * GET /api/portal/tickets/{ticket}/history
 *
 * Penjaga akses sama dengan detail tiket. Staf Viriya mendapat riwayat lengkap;
 * customer mendapat versi tersaring (tanpa divisi, alasan, catatan internal).
 */
class PortalTicketHistoryController extends Controller
{
    public function __construct(
        private TicketAccessService $access,
        private TicketHistoryService $history,
    ) {}

    public function index(Request $request, Ticket $ticket)
    {
        $user = $request->user();

        if (!$this->access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $this->history->forUser($ticket, $user)]);
    }
}
