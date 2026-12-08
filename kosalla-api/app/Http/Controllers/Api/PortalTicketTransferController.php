<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\TransferTicketRequest;
use App\Models\Ticket;
use App\Notifications\TicketTransferredNotification;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\NotificationRecipientService;
use App\Services\TicketTransferService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

class PortalTicketTransferController extends Controller
{
    public function __construct(private TicketTransferService $service) {}

    /**
     * GET /api/portal/transfer-targets/{ticket}
     * Daftar team tujuan (se-org, exclude team tiket saat ini) + flag has_lead.
     */
    public function targets(Request $request, Ticket $ticket)
    {
        if (!$this->service->canTransfer($request->user(), $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $this->service->targetsFor($ticket)]);
    }

    /**
     * PATCH /api/portal/tickets/{ticket}/transfer
     * Lempar tiket: team_group_id → team tujuan, PIC dipilih otomatis di sana.
     */
    public function transfer(TransferTicketRequest $request, Ticket $ticket)
    {
        $user = $request->user();

        if (!$this->service->canTransfer($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $data = $request->validated();

        // Validasi team tujuan di application layer (no exists/FK).
        $toTeam = $this->service->resolveValidTarget($ticket, (int) $data['to_team_group_id']);
        if (!$toTeam) {
            return response()->json([
                'message' => 'Team tujuan tidak valid (harus team aktif lain di organisasi yang sama).',
                'errors'  => ['to_team_group_id' => ['Team tujuan tidak valid.']],
            ], 422);
        }

        // Team tujuan wajib punya Team Lead aktif.
        $lead = $this->service->resolveLead($toTeam);
        if (!$lead) {
            return response()->json([
                'message' => 'Team tujuan tidak punya Team Lead aktif.',
                'errors'  => ['to_team_group_id' => ['Team tujuan tidak punya Team Lead aktif.']],
            ], 422);
        }

        // Simpan state lama untuk audit + email.
        // "Tim penanganan" diturunkan dari handler bila team_group_id null.
        $fromTeamIds = $this->service->currentHandlingTeamIds($ticket);
        $fromTeamName = $this->service->currentHandlingTeamName($ticket);
        $note = (string) $data['note'];

        // Paket penugasan: divisi pindah ke tujuan, tercatat di riwayat, lalu
        // PIC dipilih otomatis di divisi tujuan (bisa menunggu bila tak ada
        // yang tersedia). Satu transaksi.
        $result = app(TicketAssignmentService::class)
            ->transfer($ticket, $user, (int) $toTeam->id, $note);
        $ticket->refresh();

        // Audit tambahan di log file (riwayat utama ada di ticket_events).
        Log::info('ticket.transferred', [
            'ticket_id'           => $ticket->id,
            'by_user_id'          => $user->id,
            'from_team_group_ids' => $fromTeamIds,
            'to_team_group_id'    => $toTeam->id,
            'new_assignee_id'     => $ticket->assigned_to,
            'note'                => $note,
            'at'                  => now()->toISOString(),
        ]);

        // Email cukup ke PIC baru; menunggu PIC → Team Lead aktif divisi tujuan.
        $recipientService = app(NotificationRecipientService::class);
        $recipients = $result->user
            ? collect([$result->user])
            : $recipientService->divisionLeads((int) $toTeam->id, (int) $ticket->organization_id);
        $recipients = $recipients->filter(fn ($u) => $u && !empty($u->email))->unique('id')->values();

        if ($recipients->isNotEmpty()) {
            $recipientService->logDispatch(
                TicketTransferredNotification::class,
                $ticket,
                $recipients,
                'ticket.transfer'
            );
            Notification::send(
                $recipients,
                new TicketTransferredNotification(
                    $ticket,
                    $fromTeamName,
                    $toTeam->name,
                    (string) ($user->name ?? '-'),
                    $note
                )
            );
        }

        return response()->json([
            'message' => 'Ticket transferred',
            'data'    => $ticket->load([
                'assignee:id,name,email',
                'teamGroup:id,name',
            ]),
        ]);
    }
}
