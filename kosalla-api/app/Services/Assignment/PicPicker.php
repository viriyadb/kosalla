<?php

namespace App\Services\Assignment;

use App\Models\TicketEvent;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Pemilih PIC otomatis (fitur 9 fase 2).
 *
 * Aturan (SPEC penugasan tahap 1):
 * 1. Kandidat = anggota AKTIF divisi AKTIF (team_group_user.is_active,
 *    team_groups.is_active; divisi nonaktif → tanpa kandidat), semua peran tim
 *    (Team Lead ikut), dan staf Viriya (master_role 1/2).
 * 2. Buang yang tidak tersedia menurut AvailabilityChecker.
 * 3. Tiket aktif paling sedikit (lintas semua divisi & organisasi).
 * 4. Seri → paling lama tidak dapat tiket (belum pernah = paling lama).
 * 5. Masih seri → users.id terkecil.
 *
 * Class ini hanya MEMBACA. Penulisan + penguncian ada di TicketAssignmentService.
 */
class PicPicker
{
    public const WAITING_NOTE = 'Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit.';

    public const CLOSED_STATUSES = ['closed', 'close'];

    /** Revisi B10: Team Lead hanya dipilih bila tak ada anggota lain yang tersedia. */
    public const LEAD_FALLBACK_NOTE = 'Tidak ada anggota lain yang tersedia, Team Lead dipilih sebagai cadangan.';

    public function __construct(private AvailabilityChecker $availability) {}

    /**
     * Snapshot kandidat divisi, urut dari yang paling layak dipilih.
     * Item: user_id, name, role, is_lead, active_count, last_assigned_at (ISO|null),
     * available, status.
     *
     * @return array<int, array<string,mixed>>
     */
    public function candidates(int $teamGroupId, ?CarbonInterface $at = null): array
    {
        return $this->candidatesInTeams([$teamGroupId], $at);
    }

    /**
     * Seperti candidates(), tetapi gabungan anggota beberapa divisi (dipakai
     * Team Lead memilih PIC tiket yang belum terdistribusi). Orang yang ada di
     * beberapa divisi muncul sekali, dengan peran di divisi ber-id terkecil.
     *
     * @param  array<int,int>  $teamGroupIds
     * @return array<int, array<string,mixed>>
     */
    public function candidatesInTeams(array $teamGroupIds, ?CarbonInterface $at = null): array
    {
        if (empty($teamGroupIds)) {
            return [];
        }

        $at ??= Carbon::now();

        $members = DB::table('team_group_user')
            ->join('users', 'users.id', '=', 'team_group_user.user_id')
            ->join('team_groups', 'team_groups.id', '=', 'team_group_user.team_group_id')
            ->whereIn('team_group_user.team_group_id', $teamGroupIds)
            ->where('team_group_user.is_active', true)
            ->where('team_groups.is_active', true)
            ->whereIn('users.master_role_id', [1, 2])
            // CEO (fitur 15) membaca dan membalas, tidak dipilih jadi PIC.
            ->where('users.is_ceo', false)
            // Nonaktifkan akun (fitur 17)
            ->whereNull('users.deactivated_at')
            ->orderBy('team_group_user.team_group_id')
            ->get(['users.id', 'users.name', 'team_group_user.role'])
            ->unique('id')
            ->values();

        if ($members->isEmpty()) {
            return [];
        }

        $ids = $members->pluck('id')->map(fn ($id) => (int) $id)->all();
        $active = $this->activeCounts($ids);
        $last = $this->lastAssignedAt($ids);
        $unavailable = $this->availability->unavailable($ids, $at);

        $rows = $members->map(function ($m) use ($active, $last, $unavailable) {
            $id = (int) $m->id;

            return [
                'user_id'          => $id,
                'name'             => $m->name,
                'role'             => $m->role,
                'is_lead'          => $m->role === 'team-lead',
                'active_count'     => $active[$id] ?? 0,
                'last_assigned_at' => isset($last[$id]) ? Carbon::parse($last[$id])->toISOString() : null,
                'available'        => !isset($unavailable[$id]),
                'status'           => $unavailable[$id] ?? 'Tersedia',
            ];
        })->all();

        usort($rows, fn ($a, $b) => $this->compare($a, $b));

        return array_values($rows);
    }

    public function pick(int $teamGroupId, ?CarbonInterface $at = null): PicPickResult
    {
        $rows = $this->candidates($teamGroupId, $at);
        $available = array_values(array_filter($rows, fn ($r) => $r['available']));

        if (empty($available)) {
            return new PicPickResult($teamGroupId, null, $this->label($rows, null), self::WAITING_NOTE);
        }

        $winner = $available[0];
        $user = User::find($winner['user_id']);

        return new PicPickResult($teamGroupId, $user, $this->label($rows, $winner), $this->note($available));
    }

    /**
     * Jumlah tiket aktif per user (lintas divisi & organisasi).
     *
     * @param  array<int,int>  $userIds
     * @return array<int,int>
     */
    public function activeCounts(array $userIds): array
    {
        if (empty($userIds)) {
            return [];
        }

        return DB::table('tickets')
            ->whereIn('assigned_to', $userIds)
            ->whereNotIn('status', self::CLOSED_STATUSES)
            ->groupBy('assigned_to')
            ->selectRaw('assigned_to, COUNT(*) AS c')
            ->pluck('c', 'assigned_to')
            ->mapWithKeys(fn ($c, $id) => [(int) $id => (int) $c])
            ->all();
    }

    /**
     * Kapan terakhir tiap user menerima tiket (dari riwayat).
     *
     * @param  array<int,int>  $userIds
     * @return array<int,string>
     */
    public function lastAssignedAt(array $userIds): array
    {
        if (empty($userIds)) {
            return [];
        }

        return DB::table('ticket_events')
            ->whereIn('to_user_id', $userIds)
            ->whereIn('type', TicketEvent::RECEIVING_TYPES)
            ->groupBy('to_user_id')
            ->selectRaw('to_user_id, MAX(created_at) AS last_at')
            ->pluck('last_at', 'to_user_id')
            ->mapWithKeys(fn ($at, $id) => [(int) $id => (string) $at])
            ->all();
    }

    /**
     * Urutan kelayakan: tersedia dulu, bukan Team Lead dulu (revisi B10: TL hanya
     * cadangan), beban, terlama tak dapat tiket (null = paling lama), id.
     */
    private function compare(array $a, array $b): int
    {
        return [$b['available'], $a['is_lead'], $a['active_count'], $a['last_assigned_at'] !== null, $a['last_assigned_at'] ?? '', $a['user_id']]
            <=> [$a['available'], $b['is_lead'], $b['active_count'], $b['last_assigned_at'] !== null, $b['last_assigned_at'] ?? '', $b['user_id']];
    }

    /** Isi kolom "Hasil" tiap kandidat. */
    private function label(array $rows, ?array $winner): array
    {
        return array_map(function ($r) use ($winner) {
            $r['result'] = match (true) {
                !$r['available'] => 'Tidak tersedia',
                $winner !== null && $r['user_id'] === $winner['user_id'] => 'Terpilih',
                $winner !== null && $r['is_lead'] && !$winner['is_lead'] => 'Team Lead (cadangan)',
                $winner !== null && $r['active_count'] > $winner['active_count'] => 'Beban lebih banyak',
                $winner !== null && $r['last_assigned_at'] === $winner['last_assigned_at'] => 'Seri, urutan akun',
                default => 'Seri, lebih baru dapat tiket',
            };

            return $r;
        }, $rows);
    }

    /** Kalimat alasan pemilihan (sudah diurutkan, $available[0] = pemenang). */
    private function note(array $available): string
    {
        $winner = $available[0];

        // Revisi B10: pemenang Team Lead berarti tak ada anggota lain yang tersedia.
        if ($winner['is_lead']) {
            return self::LEAD_FALLBACK_NOTE;
        }
        // Team Lead tidak ikut dibandingkan (hanya cadangan).
        $leadsAvailable = count(array_filter($available, fn ($r) => $r['is_lead'])) > 0;
        $available = array_values(array_filter($available, fn ($r) => !$r['is_lead']));

        if (count($available) === 1) {
            return $leadsAvailable
                ? 'Satu-satunya anggota yang tersedia selain Team Lead (Team Lead hanya cadangan).'
                : 'Satu-satunya anggota yang tersedia di divisi ini.';
        }

        $n = $winner['active_count'];
        $tied = array_values(array_filter(
            array_slice($available, 1),
            fn ($r) => $r['active_count'] === $n
        ));

        if (empty($tied)) {
            return "Tiket aktif paling sedikit ({$n}).";
        }

        $prefix = "Tiket aktif paling sedikit ({$n}), seri dengan " . count($tied) . ' orang lain; ';
        $sameTime = array_filter($tied, fn ($r) => $r['last_assigned_at'] === $winner['last_assigned_at']);

        if (empty($sameTime)) {
            return $prefix . 'paling lama tidak dapat tiket.';
        }

        return $prefix . ($winner['last_assigned_at'] === null
            ? 'sama-sama belum pernah dapat tiket, dipilih urutan akun.'
            : 'waktu terakhir dapat tiket sama, dipilih urutan akun.');
    }
}
