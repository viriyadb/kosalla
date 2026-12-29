<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TeamGroup;
use App\Models\User;
use App\Models\UserUnavailability;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TeamLeadScope;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Ketersediaan PIC (fitur 10 fase 2).
 *  - GET    /api/portal/availability
 *  - POST   /api/portal/availability/{user}  { team_group_id, until, reason, note? }
 *  - DELETE /api/portal/availability/{user}?team_group_id=
 */
class PortalAvailabilityController extends Controller
{
    public function __construct(
        private TeamLeadScope $scope,
        private PicPicker $picker,
    ) {}

    public function index(Request $request)
    {
        $user = $request->user();
        if (!$this->scope->isStaff($user)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $teams = TeamGroup::whereIn('id', $this->scope->manageableTeamIds($user))->orderBy('name')->get(['id', 'name']);

        return response()->json(['data' => $teams->map(fn (TeamGroup $t) => [
            'id'      => $t->id,
            'name'    => $t->name,
            'members' => $this->members($t->id),
        ])->values()]);
    }

    public function store(Request $request, User $user)
    {
        $today = Carbon::now(UserUnavailability::TIMEZONE)->toDateString();
        $max = Carbon::now(UserUnavailability::TIMEZONE)->addDays(365)->toDateString();

        $data = $request->validate([
            'team_group_id' => ['required', 'integer'],
            'until'         => ['required', 'date_format:Y-m-d', "after_or_equal:{$today}", "before_or_equal:{$max}"],
            'reason'        => ['required', 'in:' . implode(',', UserUnavailability::REASONS)],
            'note'          => ['nullable', 'string', 'max:500'],
        ], [
            'until.required'        => 'Tanggal wajib diisi.',
            'until.date_format'     => 'Format tanggal tidak dikenal.',
            'until.after_or_equal'  => 'Tanggal paling cepat hari ini.',
            'until.before_or_equal' => 'Tanggal paling lambat satu tahun dari hari ini.',
            'reason.required'       => 'Alasan wajib dipilih.',
            'reason.in'             => 'Alasan tidak dikenal.',
            'note.max'              => 'Catatan maksimal 500 karakter.',
        ]);

        $actor = $request->user();
        if (!$this->scope->canManageMember($actor, (int) $data['team_group_id'], $user->id)) {
            return response()->json(['message' => TeamLeadScope::FORBIDDEN], 403);
        }

        DB::transaction(function () use ($user, $actor, $data) {
            $this->endActive($user, $actor);
            UserUnavailability::create([
                'user_id'    => $user->id,
                'until_date' => $data['until'],
                'reason'     => $data['reason'],
                'note'       => isset($data['note']) && trim($data['note']) !== '' ? trim($data['note']) : null,
                'created_by' => $actor->id,
            ]);
        });

        return response()->json(['message' => 'Ditandai tidak tersedia', 'data' => $this->member((int) $data['team_group_id'], $user->id)], 201);
    }

    public function destroy(Request $request, User $user)
    {
        $teamId = (int) $request->query('team_group_id');
        $actor = $request->user();
        if (!$this->scope->canManageMember($actor, $teamId, $user->id)) {
            return response()->json(['message' => TeamLeadScope::FORBIDDEN], 403);
        }

        $this->endActive($user, $actor);

        return response()->json(['message' => 'Tersedia lagi', 'data' => $this->member($teamId, $user->id)]);
    }

    private function endActive(User $user, User $actor): void
    {
        UserUnavailability::where('user_id', $user->id)->activeAt()->update(['ended_at' => now(), 'ended_by' => $actor->id]);
    }

    /** Anggota divisi (urutan PicPicker) + rincian periode tidak tersedia yang berlaku. */
    private function members(int $teamId): array
    {
        $rows = $this->picker->candidates($teamId);
        $periods = UserUnavailability::whereIn('user_id', array_column($rows, 'user_id'))
            ->activeAt()->orderBy('id')->get()->keyBy('user_id');

        return array_map(function (array $r) use ($periods) {
            $p = $periods->get($r['user_id']);

            return $r + [
                'unavailable_until'  => $p?->until_date?->toDateString(),
                'unavailable_reason' => $p?->reason,
                'unavailable_note'   => $p?->note,
            ];
        }, $rows);
    }

    private function member(int $teamId, int $userId): ?array
    {
        return collect($this->members($teamId))->firstWhere('user_id', $userId);
    }
}
