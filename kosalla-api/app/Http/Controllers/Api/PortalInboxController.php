<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Bell\BellService;
use Illuminate\Http\Request;
use Illuminate\Notifications\DatabaseNotification;

/**
 * Lonceng notifikasi (fitur 16 fase 2). Hanya notifikasi milik sendiri.
 *  - GET  /api/portal/inbox?filter=unread
 *  - GET  /api/portal/inbox/count
 *  - POST /api/portal/inbox/{id}/read
 *  - POST /api/portal/inbox/read-all
 */
class PortalInboxController extends Controller
{
    private const LIMIT = 20;

    public function index(Request $request)
    {
        $user = $request->user();

        $rows = $user->notifications()
            ->where('type', BellService::TYPE)
            ->when($request->query('filter') === 'unread', fn ($q) => $q->whereNull('read_at'))
            ->reorder()
            ->orderByDesc('seq')
            ->limit(self::LIMIT)
            ->get()
            ->map(fn (DatabaseNotification $n) => [
                'id'            => $n->id,
                'kind'          => $n->data['kind'] ?? null,
                'title'         => $n->data['title'] ?? '',
                'message'       => $n->data['message'] ?? '',
                'ticket_id'     => $n->data['ticket_id'] ?? null,
                'ticket_number' => $n->data['ticket_number'] ?? null,
                'read_at'       => $n->read_at?->toISOString(),
                'created_at'    => $n->created_at?->toISOString(),
            ])
            ->values();

        return response()->json(['data' => $rows, 'unread' => $this->unread($request)]);
    }

    public function count(Request $request)
    {
        return response()->json(['unread' => $this->unread($request)]);
    }

    public function read(Request $request, string $id)
    {
        $n = $request->user()->notifications()->where('type', BellService::TYPE)->whereKey($id)->first();
        if (!$n) {
            return response()->json(['message' => 'Data tidak ditemukan atau sudah dihapus.'], 404);
        }
        $n->markAsRead();

        return response()->json(['unread' => $this->unread($request)]);
    }

    /**
     * Revisi T14: lonceng belum-dibaca milik user untuk satu tiket jadi terbaca
     * (dipanggil saat detail tiket dibuka). Tiket tanpa lonceng → tetap 200.
     */
    public function readTicket(Request $request, int $ticket)
    {
        $request->user()->unreadNotifications()
            ->where('type', BellService::TYPE)
            ->where('data->ticket_id', $ticket)
            ->update(['read_at' => now()]);

        return response()->json(['unread' => $this->unread($request)]);
    }

    public function readAll(Request $request)
    {
        $request->user()->unreadNotifications()->where('type', BellService::TYPE)->update(['read_at' => now()]);

        return response()->json(['unread' => 0]);
    }

    private function unread(Request $request): int
    {
        return $request->user()->unreadNotifications()->where('type', BellService::TYPE)->count();
    }
}
