<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\Ticket;
use App\Services\TicketPdfService;
use App\Services\TicketVisibilityService;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Export tiket ke PDF (fitur 6). Hanya superadmin & viriyastaff
 * (middleware master_role + dicek lagi di sini), staf dibatasi
 * aturan lihat organisasi yang sama dengan daftar/detail tiket portal.
 */
class TicketPdfController extends Controller
{
    public function __construct(
        private TicketPdfService $pdf,
        private TicketVisibilityService $visibility,
    ) {
    }

    private function isStaff(Request $request): bool
    {
        return in_array((int) $request->user()?->master_role_id, [1, 2], true);
    }

    /**
     * GET /api/tickets/report-pdf?organization_id=&from=&to=&status=
     * Daftar tiket satu organisasi. Tanggal = tanggal WIB. Maks 500 tiket.
     */
    public function report(Request $request)
    {
        if (!$this->isStaff($request)) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $toRules = ['nullable', 'date_format:Y-m-d'];
        if ($request->filled('from')) {
            $toRules[] = 'after_or_equal:from';
        }

        $v = $request->validate([
            'organization_id' => ['required', 'integer'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => $toRules,
            'status' => ['nullable', 'in:open,in_progress,resolved,closed'],
        ], [
            'organization_id.required' => 'Organisasi wajib dipilih.',
            'organization_id.integer' => 'Organisasi tidak valid.',
            'from.date_format' => 'Tanggal "Dari" tidak valid.',
            'to.date_format' => 'Tanggal "Sampai" tidak valid.',
            'to.after_or_equal' => 'Tanggal "Dari" tidak boleh setelah "Sampai".',
            'status.in' => 'Status tidak valid.',
        ]);

        $from = $v['from'] ?? null;
        $to = $v['to'] ?? null;
        $status = $v['status'] ?? null;

        $organization = Organization::find((int) $v['organization_id']);
        if (!$organization) {
            return response()->json(['message' => 'Organisasi tidak ditemukan.'], 404);
        }

        $user = $request->user();
        if (!$this->visibility->canSeeOrganization($user, (int) $organization->id)) {
            return response()->json(['message' => 'Anda tidak punya akses ke organisasi ini.'], 403);
        }

        // Hitung dulu: lewat batas → tolak sebelum data diambil/dirender.
        $query = $this->pdf->reportQuery((int) $organization->id, $from, $to, $status);
        $total = (clone $query)->count();
        if ($total > TicketPdfService::REPORT_LIMIT) {
            return response()->json([
                'message' => TicketPdfService::limitMessage($total, (int) $user->master_role_id === 1),
            ], 422);
        }

        $this->raiseLimitsForReport();
        $data = $this->pdf->reportViewData($organization, $query, $from, $to, $status, $user, now());

        return $this->download(
            'pdf.ticket-report',
            $data,
            TicketPdfService::reportFilename((string) $organization->name, (int) $organization->id, $from, $to)
        );
    }

    /**
     * GET /api/tickets/{ticket}/pdf?internal=1
     */
    public function ticket(Request $request, Ticket $ticket)
    {
        // Pertahanan berlapis: route sudah dibatasi master_role.
        if (!$this->isStaff($request)) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $user = $request->user();
        if (!$this->visibility->canSeeOrganization($user, (int) $ticket->organization_id)) {
            return response()->json(['message' => 'Anda tidak punya akses ke tiket ini.'], 403);
        }

        $internal = $request->boolean('internal');
        $data = $this->pdf->ticketViewData($ticket, $internal, $user, now());

        return $this->download(
            'pdf.ticket-detail',
            $data,
            TicketPdfService::ticketFilename((string) $ticket->ticket_number, $internal)
        );
    }

    /**
     * Report ±500 tiket butuh sekitar 160 MB dan beberapa detik, sedangkan PHP hosting
     * sering dibatasi 128M / 30 detik. Batas yang lebih rendah dinaikkan, tidak pernah diturunkan.
     */
    private function raiseLimitsForReport(): void
    {
        $limit = (string) ini_get('memory_limit');
        if ($limit !== '-1' && ini_parse_quantity($limit) < 256 * 1024 * 1024) {
            ini_set('memory_limit', '256M');
        }
        // 0 = tanpa batas (CLI); hanya batas pendek yang dinaikkan.
        $max = (int) ini_get('max_execution_time');
        if ($max > 0 && $max < 120 && function_exists('set_time_limit')) {
            @set_time_limit(120);
        }
    }

    private function download(string $view, array $data, string $filename): Response
    {
        $response = $this->pdf->renderPdf($view, $data)->download($filename);

        // Isi bisa memuat catatan internal: jangan disimpan cache perantara.
        $response->headers->set('Cache-Control', 'no-store, private');

        return $response;
    }
}
