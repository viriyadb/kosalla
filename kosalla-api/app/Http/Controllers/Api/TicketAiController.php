<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\Ai\AiBusy;
use App\Services\Ai\AiFeatureNotAllowed;
use App\Services\Ai\AiGate;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\TicketClosed;
use App\Services\Ai\TicketDraftService;
use App\Services\Ai\TicketSummaryService;
use App\Services\TicketAccessService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * AI untuk staf di detail tiket (G4 fitur 24 draf balasan, 26 ringkasan). Hanya
 * staf yang boleh melihat tiket; fitur/organisasi mati → 403; draf tiket tertutup →
 * 422; server AI → 503/429.
 */
class TicketAiController extends Controller
{
    public function __construct(private TicketAccessService $access, private TicketSummaryService $summaries) {}

    public function show(Request $request, Ticket $ticket, AiGate $gate): JsonResponse
    {
        return $this->guarded($request, $ticket, fn () => response()->json([
            'draft' => $gate->allows('draft', (int) $ticket->organization_id),
            'summary' => $gate->allows('summary', (int) $ticket->organization_id),
            'latest_summary' => $this->summaries->latest($ticket),
        ]));
    }

    public function draft(Request $request, Ticket $ticket, TicketDraftService $drafts): JsonResponse
    {
        return $this->guarded($request, $ticket, fn () => response()->json($drafts->draft($ticket)));
    }

    public function summary(Request $request, Ticket $ticket): JsonResponse
    {
        return $this->guarded($request, $ticket, function () use ($request, $ticket) {
            $this->summaries->summarize($ticket, $request->user());

            return response()->json($this->summaries->latest($ticket));
        });
    }

    private function guarded(Request $request, Ticket $ticket, Closure $fn): JsonResponse
    {
        $user = $request->user();
        if (!$this->access->isStaff($user) || !$this->access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        try {
            return $fn();
        } catch (AiFeatureNotAllowed) {
            return response()->json(['message' => AiFeatureNotAllowed::MESSAGE], 403);
        } catch (TicketClosed) {
            return response()->json(['message' => TicketClosed::MESSAGE], 422);
        } catch (AiBusy) {
            return response()->json(['message' => AiBusy::MESSAGE], 429);
        } catch (AiUnavailable $e) {
            $e->reportOnce();

            return response()->json(['message' => AiUnavailable::MESSAGE], 503);
        }
    }
}
