<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Models\UserUnavailability;
use App\Services\Assignment\PicChangeNotifier;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\ReassignPlanner;
use App\Services\Assignment\TeamLeadScope;
use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Alihkan tiket aktif anggota divisi (fitur 10 fase 2).
 *  - GET  /api/portal/teams/{team}/members/{user}/tickets
 *  - POST /api/portal/teams/{team}/members/{user}/reassign
 *         { ticket_ids[], mode: auto|one, to_user_id?, dry_run? }
 */
class PortalReassignController extends Controller
{
    public function __construct(
        private TeamLeadScope $scope,
        private ReassignPlanner $planner,
        private TicketAssignmentService $assignment,
        private PicChangeNotifier $notifier,
    ) {}

    public function tickets(Request $request, TeamGroup $team, User $user)
    {
        if (!$this->scope->canManageMember($request->user(), $team->id, $user->id)) {
            return response()->json(['message' => TeamLeadScope::FORBIDDEN], 403);
        }

        $rows = $this->activeTickets($team->id, $user->id)
            ->with('organization:id,name')
            ->orderBy('id')
            ->get(['id', 'ticket_number', 'subject', 'priority', 'created_at', 'organization_id']);

        return response()->json(['data' => $rows->map(fn (Ticket $t) => [
            'id'            => $t->id,
            'ticket_number' => $t->ticket_number,
            'subject'       => $t->subject,
            'priority'      => $t->priority,
            'created_at'    => $t->created_at?->toISOString(),
            'organization'  => $t->organization?->name,
        ])->values()]);
    }

    public function reassign(Request $request, TeamGroup $team, User $user)
    {
        $data = $request->validate([
            'ticket_ids'   => ['required', 'array', 'min:1', 'max:50'],
            'ticket_ids.*' => ['integer', 'distinct'],
            'mode'         => ['required', 'in:auto,one'],
            'to_user_id'   => ['required_if:mode,one', 'nullable', 'integer'],
            'dry_run'      => ['sometimes', 'boolean'],
        ], [
            'ticket_ids.required'    => 'Pilih minimal satu tiket.',
            'ticket_ids.min'         => 'Pilih minimal satu tiket.',
            'ticket_ids.max'         => 'Maksimal 50 tiket sekali alihkan.',
            'mode.in'                => 'Cara membagi tidak dikenal.',
            'to_user_id.required_if' => 'Pilih anggota tujuan.',
        ]);

        $actor = $request->user();
        if (!$this->scope->canManageMember($actor, $team->id, $user->id)) {
            return response()->json(['message' => TeamLeadScope::FORBIDDEN], 403);
        }

        $ids = array_map('intval', $data['ticket_ids']);
        $tickets = $this->activeTickets($team->id, $user->id)->whereIn('id', $ids)->get();
        if ($tickets->count() !== count($ids)) {
            return response()->json(['message' => "Ada tiket yang bukan tiket aktif {$user->name} di divisi ini."], 422);
        }

        try {
            $plan = $this->planner->plan($team->id, $user->id, $tickets, $data['mode'], isset($data['to_user_id']) ? (int) $data['to_user_id'] : null);
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        if ($request->boolean('dry_run')) {
            return response()->json(['data' => $plan]);
        }

        [$reason, $note] = $this->reasonFor($user);

        try {
            DB::transaction(function () use ($plan, $tickets, $actor, $reason, $note, $team, $user, $ids) {
                // Periksa ulang pada baris terkunci: tiket bisa saja sudah diganti PIC-nya,
                // dilempar, atau ditutup sejak rencana dihitung.
                // (FOR UPDATE tidak boleh dipakai bersama COUNT di Postgres, jadi ambil id-nya.)
                $still = $this->activeTickets($team->id, $user->id)->whereIn('id', $ids)->lockForUpdate()->pluck('id')->count();
                if ($still !== count($ids)) {
                    throw new \DomainException('Sebagian tiket baru saja berubah. Muat ulang lalu coba lagi.');
                }

                foreach ($plan as $p) {
                    $this->assignment->changePic($tickets->firstWhere('id', $p['ticket_id']), $actor, $p['to_user_id'], $reason, $note);
                }
            });
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        foreach ($plan as $p) {
            $this->notifier->notify(
                Ticket::withoutGlobalScope(\App\Models\Scopes\ExcludeInternalTickets::class)->findOrFail($p['ticket_id']),
                $actor, $user, $reason, $note
            );
        }

        return response()->json(['message' => count($plan) . ' tiket dialihkan.', 'data' => $plan]);
    }

    /** Tiket aktif $userId yang divisinya $teamId (termasuk tiket internal ke tim ini). */
    private function activeTickets(int $teamId, int $userId)
    {
        return Ticket::withoutGlobalScope(\App\Models\Scopes\ExcludeInternalTickets::class)
            ->where('team_group_id', $teamId)
            ->where('assigned_to', $userId)
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES);
    }

    /**
     * Alasan di riwayat: alasan ketidaktersediaan orang itu kalau termasuk
     * alasan ganti PIC (Cuti/Sakit/Dinas luar), selain itu "Beban kerja".
     *
     * @return array{0:string,1:string}
     */
    private function reasonFor(User $user): array
    {
        $away = UserUnavailability::where('user_id', $user->id)->activeAt()->orderByDesc('id')->value('reason');
        $reason = $away !== null && $away !== 'Lainnya' && in_array($away, TicketAssignmentService::CHANGE_REASONS, true)
            ? $away
            : 'Beban kerja';

        return [$reason, "Dialihkan dari {$user->name}"];
    }
}
