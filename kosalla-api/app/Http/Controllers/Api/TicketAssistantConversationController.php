<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AssistantConversation;
use App\Models\Ticket;
use App\Services\TicketAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Catatan "Sebelum tiket dibuat" (G4 §4.2): percakapan Asisten yang tertaut ke
 * tiket. Khusus staf yang boleh melihat tiket; customer tidak pernah melihatnya.
 */
class TicketAssistantConversationController extends Controller
{
    public function __invoke(Request $request, Ticket $ticket, TicketAccessService $access): JsonResponse
    {
        $user = $request->user();
        if (!$access->isStaff($user) || !$access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $conversation = AssistantConversation::query()->where('ticket_id', $ticket->id)->latest('id')->first();

        return response()->json([
            'conversation' => $conversation ? [
                'id' => $conversation->id,
                'created_at' => $conversation->created_at?->toIso8601String(),
                'messages' => AssistantMessageRows::of($conversation),
            ] : null,
        ]);
    }
}
