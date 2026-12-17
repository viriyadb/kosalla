<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiDocument;
use App\Models\User;
use App\Services\Ai\AiDocumentAccess;
use App\Services\Ai\AiDocumentStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Dokumen sumber AI (G4 fitur 27). Lihat: superadmin + staf (dokumen timnya).
 * Kelola: superadmin + Team Lead/Engineer Manager untuk produk & organisasi timnya.
 * Tidak bergantung pada tombol AI: dokumen boleh disiapkan sebelum AI dinyalakan.
 */
class AiDocumentController extends Controller
{
    public const FORBIDDEN = 'Anda tidak berhak mengelola dokumen untuk produk/organisasi ini.';

    private const FILE_RULES = ['required', 'file', 'mimes:pdf,docx,pptx,xlsx,png,jpg,jpeg', 'max:51200'];

    private const FILE_MESSAGES = [
        'file.mimes' => 'Format file harus PDF, DOCX, PPTX, XLSX, PNG, atau JPG.',
        'file.max' => 'Ukuran file maksimal 50 MB.',
        'file.required' => 'Pilih file dokumen.',
    ];

    public function __construct(private AiDocumentAccess $access, private AiDocumentStore $store) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $docs = $this->access->visibleQuery($user)
            ->with(['product:id,name', 'organization:id,name', 'uploader:id,name'])
            ->orderByDesc('updated_at')->orderByDesc('id')
            ->get();

        return response()->json([
            'data' => $docs->map(fn (AiDocument $d) => $this->row($d, $user))->values(),
            'can_manage' => $this->access->isManager($user),
        ]);
    }

    public function options(Request $request): JsonResponse
    {
        abort_unless($this->access->isManager($request->user()), 403, self::FORBIDDEN);

        return response()->json($this->access->manageOptions($request->user()));
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $doc = $this->visible($user, $id);
        $events = $doc->events()->with('user:id,name')->orderByDesc('id')->limit(10)->get()
            ->map(fn ($e) => [
                'action' => $e->action,
                'version' => $e->version,
                'by' => $e->user?->name,
                'at' => $e->created_at?->toIso8601String(),
            ])->values();

        return response()->json($this->row($doc, $user) + ['events' => $events]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'file' => self::FILE_RULES,
            'master_product_id' => ['required', 'integer', 'exists:master_products,id'],
            'organization_id' => ['nullable', 'integer', 'exists:organizations,id'],
            'audience' => ['nullable', 'in:' . implode(',', AiDocument::AUDIENCES)],
        ], self::FILE_MESSAGES);

        $user = $request->user();
        $productId = (int) $data['master_product_id'];
        $orgId = isset($data['organization_id']) ? (int) $data['organization_id'] : null;
        abort_unless($this->access->canManage($user, $productId, $orgId), 403, self::FORBIDDEN);

        $doc = $this->store->create($request->file('file'), $productId, $orgId, $data['audience'] ?? 'staff', $user);

        return response()->json($this->row($doc->fresh(), $user), 201);
    }

    public function replace(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $doc = $this->manageable($user, $id);
        $request->validate(['file' => self::FILE_RULES], self::FILE_MESSAGES);

        $this->store->replace($doc, $request->file('file'), $user);

        return response()->json($this->row($doc->fresh(), $user));
    }

    public function retry(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $doc = $this->manageable($user, $id);

        $this->store->retry($doc, $user);

        return response()->json($this->row($doc->fresh(), $user));
    }

    public function destroy(Request $request, int $id): Response
    {
        $user = $request->user();
        $this->store->delete($this->manageable($user, $id), $user);

        return response()->noContent();
    }

    private function visible(User $user, int $id): AiDocument
    {
        return $this->access->visibleQuery($user)
            ->with(['product:id,name', 'organization:id,name', 'uploader:id,name'])
            ->findOrFail($id);
    }

    private function manageable(User $user, int $id): AiDocument
    {
        $doc = $this->visible($user, $id);
        abort_unless($this->access->canManage($user, $doc->master_product_id, $doc->organization_id), 403, self::FORBIDDEN);

        return $doc;
    }

    private function row(AiDocument $d, User $user): array
    {
        $d->loadMissing(['product:id,name', 'organization:id,name', 'uploader:id,name']);

        return [
            'id' => $d->id,
            'name' => $d->original_name,
            'product' => $d->product ? ['id' => $d->product->id, 'name' => $d->product->name] : null,
            'organization' => $d->organization ? ['id' => $d->organization->id, 'name' => $d->organization->name] : null,
            'audience' => $d->audience,
            'version' => $d->version,
            'active_version' => $d->active_version,
            'status' => $d->status,
            'pages' => $d->pages,
            'error' => $d->error,
            'size' => $d->size,
            'uploaded_by' => $d->uploader?->name,
            'updated_at' => $d->updated_at?->toIso8601String(),
            'can_manage' => $this->access->canManage($user, $d->master_product_id, $d->organization_id),
        ];
    }
}
