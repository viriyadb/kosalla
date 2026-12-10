<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\AdminUser\StoreUserRequest;
use App\Http\Requests\AdminUser\UpdateUserRequest;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AdminUserController extends Controller
{
    public function index(Request $request)
    {
        $search = trim((string) $request->query('search', ''));
        $role   = trim((string) $request->query('role', ''));

        $users = User::query()
            ->with(['organization', 'location', 'masterRole'])
            ->when($search !== '', function ($q) use ($search) {
                // PostgreSQL: ilike = case-insensitive
                $q->where(function ($sub) use ($search) {
                    $sub->where('name', 'ilike', "%{$search}%")
                        ->orWhere('email', 'ilike', "%{$search}%");
                });
            })
            ->when($role !== '', function ($q) use ($role) {
                // filter berdasarkan nama role di tabel master_roles
                $q->whereHas('masterRole', function ($sub) use ($role) {
                    $sub->where('name', $role);
                });
            })
            ->latest()
            ->paginate(50)
            ->withQueryString();

        return $users;
    }

    public function store(StoreUserRequest $request)
    {
        $data = $request->validated();

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
            'organization_id' => $data['organization_id'],
            'location_id' => $data['location_id'] ?? null,
            'master_role_id' => $data['master_role_id'],
            'is_ceo' => (int) $data['master_role_id'] === 2 && (bool) ($data['is_ceo'] ?? false),
        ]);

        return response()->json(
            $user->load(['organization','location','masterRole']),
            201
        );
    }

    public function show(User $user)
    {
        return $user->load(['organization','location','masterRole']);
    }

    public function update(UpdateUserRequest $request, User $user)
    {
        $data = $request->validated();

        $payload = [
            'name' => $data['name'] ?? $user->name,
            'email' => $data['email'] ?? $user->email,
            'organization_id' => $data['organization_id'] ?? $user->organization_id,
            'location_id' => array_key_exists('location_id', $data) ? $data['location_id'] : $user->location_id,
            'master_role_id' => $data['master_role_id'] ?? $user->master_role_id,
        ];
        // Role CEO (fitur 15): hanya untuk viriyastaff; ganti role lain → lepas.
        $payload['is_ceo'] = (int) $payload['master_role_id'] === 2
            && (bool) ($data['is_ceo'] ?? $user->is_ceo);

        if (!empty($data['password'])) {
            $payload['password'] = Hash::make($data['password']);
        }

        $user->update($payload);

        return $user->load(['organization','location','masterRole']);
    }

    public function destroy(User $user)
    {
        // Nonaktifkan akun (fitur 17): hapus permanen hanya tanpa jejak tiket.
        if ($this->hasTicketTrace($user)) {
            return response()->json(['message' => 'Akun ini punya jejak tiket. Nonaktifkan saja.'], 422);
        }

        $user->delete();
        return response()->json(['message' => 'User deleted']);
    }

    /** POST /api/admin/users/{user}/deactivate { reason } (fitur 17) */
    public function deactivate(Request $request, User $user)
    {
        $data = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ], [
            'reason.required' => 'Alasan wajib diisi.',
        ]);

        if ((int) $user->id === (int) $request->user()->id) {
            return response()->json(['message' => 'Tidak bisa menonaktifkan akun sendiri.'], 422);
        }

        $active = Ticket::where('assigned_to', $user->id)
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->count();
        if ($active > 0) {
            return response()->json(['message' => "Masih memegang {$active} tiket aktif. Alihkan dulu lewat Ketersediaan PIC."], 422);
        }

        // PM proyek (fitur 12): tiket proyeknya akan menggantung di antrean yang
        // tidak bisa dibuka lagi. Ganti PM dulu (antrean ikut pindah ke PM baru).
        if ($pmBlock = $this->pmBlockMessage($user)) {
            return response()->json(['message' => $pmBlock], 422);
        }

        DB::transaction(function () use ($user, $request, $data) {
            $user->forceFill([
                'deactivated_at'      => now(),
                'deactivated_by'      => $request->user()->id,
                'deactivation_reason' => trim($data['reason']),
            ])->save();
            // Token TIDAK dihapus (revisi T15): Sanctum sudah menolak token akun
            // nonaktif, dan token yang masih ada membuat sesi terbuka bisa diberi
            // tahu "akun dinonaktifkan". Token dihapus saat akun diaktifkan lagi.
        });

        return response()->json(['data' => $user->fresh()->load(['organization', 'location', 'masterRole'])]);
    }

    /** Proyek aktif yang dipegang user sebagai PM, atau proyek yang tiketnya masih menunggu distribusi. */
    private function pmBlockMessage(User $user): ?string
    {
        $projects = \App\Models\Project::where('pm_user_id', $user->id)->orderBy('id')->get(['id', 'name', 'is_active']);
        if ($projects->isEmpty()) {
            return null;
        }

        $waitingByProject = Ticket::whereIn('project_id', $projects->pluck('id'))
            ->whereNull('team_group_id')
            ->whereNull('assigned_to')
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->selectRaw('project_id, count(*) as n')
            ->groupBy('project_id')
            ->pluck('n', 'project_id');

        $blocking = $projects->filter(fn ($p) => $p->is_active || ($waitingByProject[$p->id] ?? 0) > 0);
        if ($blocking->isEmpty()) {
            return null;
        }

        $waiting = (int) $waitingByProject->sum();

        return 'Masih menjadi PM proyek ' . $blocking->pluck('name')->implode(', ')
            . ($waiting > 0 ? " ({$waiting} tiket menunggu distribusi)" : '')
            . '. Ganti PM dulu di Admin → Projects.';
    }

    /** POST /api/admin/users/{user}/activate (fitur 17) */
    public function activate(User $user)
    {
        DB::transaction(function () use ($user) {
            $user->forceFill(['deactivated_at' => null, 'deactivated_by' => null, 'deactivation_reason' => null])->save();
            // Sesi lama tidak hidup lagi setelah diaktifkan (revisi T15).
            $user->tokens()->delete();
        });

        return response()->json(['data' => $user->fresh()->load(['organization', 'location', 'masterRole'])]);
    }

    /** Pembuat tiket, PIC (pernah/sekarang), atau pernah membalas. */
    private function hasTicketTrace(User $user): bool
    {
        return Ticket::where('created_by', $user->id)->orWhere('assigned_to', $user->id)->exists()
            || TicketComment::where('user_id', $user->id)->exists()
            || DB::table('ticket_events')->where('actor_id', $user->id)->orWhere('to_user_id', $user->id)->orWhere('from_user_id', $user->id)->exists();
    }
}
