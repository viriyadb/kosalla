<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AssistantConversation;
use App\Services\TicketVisibilityService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Halaman staf "Percakapan Asisten" (G4 §4.2): superadmin semua organisasi, staf
 * organisasi yang meng-attach timnya (§3.2). Tanpa tombol buat draf artikel.
 */
class AssistantConversationController extends Controller
{
    public function __construct(private TicketVisibilityService $visibility) {}

    public function index(Request $request): JsonResponse
    {
        // Rentang hari menurut waktu terakhir percakapan; kosong = semua.
        $days = $request->validate(['days' => ['nullable', 'integer', 'min:1', 'max:366']])['days'] ?? null;

        $page = $this->visible($request)
            ->with(['organization:id,name', 'user:id,name', 'ticket:id,ticket_number'])
            ->addSelect(['first_question' => \App\Models\AssistantMessage::query()
                ->select('content')
                ->whereColumn('assistant_conversation_id', 'assistant_conversations.id')
                ->where('role', 'user')
                ->orderBy('id')
                ->limit(1)])
            ->when($request->boolean('belum_terjawab'), fn (Builder $q) => $q->where('outcome', 'belum_terjawab'))
            ->when($days, fn (Builder $q) => $q->where('updated_at', '>=', now()->subDays((int) $days)))
            ->orderByDesc('updated_at')->orderByDesc('id')
            ->paginate(20);

        return response()->json([
            'data' => collect($page->items())->map(fn (AssistantConversation $c) => [
                'id' => $c->id,
                'organization' => $c->organization?->name,
                'user' => $c->user?->name,
                'first_question' => $c->first_question,
                'outcome' => $c->outcome,
                'ticket_id' => $c->ticket_id,
                'ticket_number' => $c->ticket?->ticket_number,
                'updated_at' => $c->updated_at?->toIso8601String(),
            ])->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $c = $this->visible($request)->with(['organization:id,name', 'user:id,name', 'ticket:id,ticket_number'])->findOrFail($id);

        return response()->json([
            'id' => $c->id,
            'organization' => $c->organization?->name,
            'user' => $c->user?->name,
            'outcome' => $c->outcome,
            'ticket_id' => $c->ticket_id,
            'ticket_number' => $c->ticket?->ticket_number,
            'offer_ticket' => $c->offerTicket(),
            'messages' => AssistantMessageRows::of($c),
        ]);
    }

    /** @return Builder<AssistantConversation> */
    private function visible(Request $request): Builder
    {
        $orgIds = $this->visibility->visibleOrganizationIds($request->user());

        return AssistantConversation::query()
            ->select('assistant_conversations.*')
            ->when($orgIds !== null, fn (Builder $q) => $q->whereIn('organization_id', $orgIds->all()));
    }
}
