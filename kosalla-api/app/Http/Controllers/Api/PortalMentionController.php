<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\Mention\MentionService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;

/**
 * Mention rekan di catatan internal (fitur 14 fase 2).
 *  - GET /api/portal/tickets/{ticket}/mention-candidates
 */
class PortalMentionController extends Controller
{
    public function candidates(Request $request, Ticket $ticket, TicketAccessService $access, MentionService $mentions)
    {
        $user = $request->user();
        if (!$access->isStaff($user) || !$access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $mentions->candidates($ticket, $user)]);
    }
}
