<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\TicketPdfService;
use App\Services\TicketVisibilityService;
use Barryvdh\DomPDF\Facade\Pdf;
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

    private function download(string $view, array $data, string $filename): Response
    {
        $response = Pdf::loadView($view, $data)
            ->setPaper('a4', 'portrait')
            ->setOption('isRemoteEnabled', false) // tidak fetch resource eksternal
            ->setOption('isPhpEnabled', false)    // tidak eksekusi PHP di template
            ->setOption('isHtml5ParserEnabled', true)
            ->setOption('defaultFont', 'DejaVu Sans')
            ->download($filename);

        // Isi bisa memuat catatan internal: jangan disimpan cache perantara.
        $response->headers->set('Cache-Control', 'no-store, private');

        return $response;
    }
}
