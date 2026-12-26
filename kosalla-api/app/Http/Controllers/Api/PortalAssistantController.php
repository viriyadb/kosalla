<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AssistantConversation;
use App\Models\AssistantMessage;
use App\Services\Ai\AiBusy;
use App\Services\Ai\AiKbSearch;
use App\Services\Ai\AssistantContext;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\AssistantNotAllowed;
use App\Services\Ai\AssistantService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * Asisten AI di portal customer (G4 fitur 23). Pembungkus HTTP tipis di atas
 * AssistantService. Percakapan milik customer lain → 404; AI mati untuk organisasi
 * → 403; server AI gagal → 503, sibuk → 429 (pesan ramah, tanpa 500).
 */
class PortalAssistantController extends Controller
{
    public function __construct(private AssistantService $assistant) {}

    public function start(Request $request): JsonResponse
    {
        return $this->guarded(fn () => response()->json(
            $this->row($this->assistant->start($request->user())), 201
        ));
    }

    /** Contoh pertanyaan saat chat masih kosong: judul artikel KB produk organisasi customer. */
    public function suggestions(Request $request, AssistantContext $context, AiKbSearch $kb): JsonResponse
    {
        $orgId = (int) $request->user()->organization_id;

        return response()->json(['data' => $orgId ? $kb->suggestions($context->productIds($orgId)) : []]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json($this->row($this->own($request, $id)));
    }

    public function message(Request $request, int $id): JsonResponse
    {
        $c = $this->own($request, $id);
        $data = $request->validate(['text' => ['required', 'string', 'max:2000']], [
            'text.required' => 'Tulis pertanyaan Anda.',
            'text.max' => 'Pertanyaan maksimal 2.000 karakter.',
        ]);

        return $this->guarded(function () use ($c, $data) {
            $this->assistant->reply($c, trim($data['text']));

            return response()->json($this->row($c->fresh()));
        });
    }

    public function feedback(Request $request, int $id): JsonResponse
    {
        $m = AssistantMessage::query()->whereKey($id)
            ->whereHas('conversation', fn ($q) => $q->where('user_id', $request->user()->id))
            ->firstOrFail();
        $data = $request->validate(['answered' => ['required', 'boolean']]);

        try {
            $c = $this->assistant->feedback($m, (bool) $data['answered']);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($this->row($c));
    }

    public function resolve(Request $request, int $id): JsonResponse
    {
        $c = $this->own($request, $id);
        $this->assistant->resolve($c);

        return response()->json($this->row($c->fresh()));
    }

    public function ticketDraft(Request $request, int $id): JsonResponse
    {
        return response()->json($this->assistant->ticketDraft($this->own($request, $id)));
    }

    private function own(Request $request, int $id): AssistantConversation
    {
        return AssistantConversation::query()->whereKey($id)->where('user_id', $request->user()->id)->firstOrFail();
    }

    private function guarded(Closure $fn): JsonResponse
    {
        try {
            return $fn();
        } catch (AssistantNotAllowed) {
            return response()->json(['message' => AssistantNotAllowed::MESSAGE], 403);
        } catch (AiBusy) {
            return response()->json(['message' => AiBusy::MESSAGE], 429);
        } catch (AiUnavailable $e) {
            $e->reportOnce();

            return response()->json(['message' => AiUnavailable::MESSAGE], 503);
        }
    }

    private function row(AssistantConversation $c): array
    {
        return [
            'id' => $c->id,
            'outcome' => $c->outcome,
            'ticket_id' => $c->ticket_id,
            'offer_ticket' => $c->offerTicket(),
            'messages' => AssistantMessageRows::of($c),
        ];
    }
}
