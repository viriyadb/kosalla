<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\Kb\KbInsertService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Sisipkan artikel KB di balasan (fitur 21 fase 2).
 *  - GET /api/portal/tickets/{ticket}/kb-candidates?q=   (staf yang boleh melihat tiket)
 *  - GET /api/tickets/{ticket}/articles/{article}        (siapa pun yang boleh melihat tiket,
 *                                                          hanya artikel yang disisipkan di tiket ini)
 */
class TicketArticleController extends Controller
{
    public function __construct(private TicketAccessService $access, private KbInsertService $kb) {}

    public function candidates(Request $request, Ticket $ticket)
    {
        $user = $request->user();
        if (!$this->access->isStaff($user) || !$this->access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $this->kb->candidates($ticket, (string) $request->query('q', ''))]);
    }

    public function show(Request $request, Ticket $ticket, int $article)
    {
        if (!$this->access->canView($request->user(), $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $row = DB::table('ticket_comment_articles as tca')
            ->join('kb_articles as k', 'k.id', '=', 'tca.kb_article_id')
            ->leftJoin('master_products as mp', 'mp.id', '=', 'k.product_id')
            ->join('ticket_comments as c', 'c.id', '=', 'tca.ticket_comment_id')
            ->where('tca.ticket_id', $ticket->id)
            ->where('tca.kb_article_id', $article)
            // Hanya dari balasan publik (penjaga kalau suatu saat ada di catatan internal).
            ->where(fn ($q) => $q->where('c.is_internal', false)->orWhereNull('c.is_internal'))
            ->first(['k.id', 'k.title', 'k.slug', 'k.body_html', 'k.applies_to_version', 'k.published_at', DB::raw('mp.name as product_name')]);

        if (!$row) {
            return response()->json(['message' => 'Data tidak ditemukan atau sudah dihapus.'], 404);
        }

        return response()->json(['data' => $row]);
    }
}
