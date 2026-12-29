<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\AdminUser\StoreUserRequest;
use App\Http\Requests\AdminUser\UpdateUserRequest;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\TicketEvent;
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
            ->with(['organization', 'location', 'masterRole', 'ceoChanger:id,name'])
            ->when($search !== '', function ($q) use ($search) {
                // PostgreSQL: ilike = case-insensitive
                $q->where(function ($sub) use ($search) {
                    $sub->where('name', 'ilike', \App\Support\Like::contains($search))
                        ->orWhere('email', 'ilike', \App\Support\Like::contains($search));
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
        if ($user->is_ceo) {
            $user->forceFill(['ceo_changed_by' => $request->user()->id, 'ceo_changed_at' => now()])->save();
        }

        return response()->json(
            $user->load(['organization', 'location', 'masterRole', 'ceoChanger:id,name']),
            201
        );
    }

    public function show(User $user)
    {
        return $user->load(['organization', 'location', 'masterRole', 'ceoChanger:id,name']);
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

        if ($payload['is_ceo'] !== (bool) $user->is_ceo) {
            // Revisi B9b: CEO tidak bisa menjadi PM → PM proyek aktif tidak bisa dijadikan CEO.
            if ($payload['is_ceo']) {
                $pmOf = \App\Models\Project::where('pm_user_id', $user->id)->where('is_active', true)->orderBy('name')->pluck('name');
                if ($pmOf->isNotEmpty()) {
                    return response()->json(['message' => 'Masih menjadi PM proyek ' . $pmOf->implode(', ') . '. Ganti PM dulu.'], 422);
                }
            }
            // Revisi B9a: catat siapa & kapan role CEO diubah.
            $user->forceFill(['ceo_changed_by' => $request->user()->id, 'ceo_changed_at' => now()]);
        }

        $user->update($payload);

        return $user->load(['organization', 'location', 'masterRole', 'ceoChanger:id,name']);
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
            'ticket_action' => ['nullable', 'in:move,close'],
            'new_reporter_id' => ['nullable', 'integer'],
        ], [
            'reason.required' => 'Alasan wajib diisi.',
        ]);

        if ((int) $user->id === (int) $request->user()->id) {
            return response()->json(['message' => 'Tidak bisa menonaktifkan akun sendiri.'], 422);
        }

        // Revisi B7: customer dengan tiket terbuka → pindahkan pelapor atau tutup tiketnya.
        $openReported = $this->openReportedTickets($user);
        $newReporter = null;
        if ($openReported->isNotEmpty()) {
            $action = $data['ticket_action'] ?? null;
            if ($action === null) {
                return response()->json(['message' => "Akun ini masih punya {$openReported->count()} tiket terbuka. Pilih: pindahkan pelapor atau tutup tiketnya."], 422);
            }
            if ($action === 'move') {
                $newReporter = $this->colleagues($user)->firstWhere('id', (int) ($data['new_reporter_id'] ?? 0));
                if (!$newReporter) {
                    return response()->json(['message' => 'Pilih rekan aktif dari organisasi yang sama.'], 422);
                }
            }
        }

        // Termasuk tiket internal (ke RND): jangan sampai menggantung tanpa PIC aktif.
        $active = Ticket::withoutGlobalScope(\App\Models\Scopes\ExcludeInternalTickets::class)
            ->where('assigned_to', $user->id)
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

        DB::transaction(function () use ($user, $request, $data, $openReported, $newReporter) {
            $admin = $request->user();
            foreach ($openReported as $t) {
                if ($newReporter) {
                    $t->forceFill(['created_by' => $newReporter->id])->save();
                    TicketEvent::record($t, TicketEvent::REPORTER_CHANGED, [
                        'actor_id'     => $admin->id,
                        'from_user_id' => $user->id,
                        'to_user_id'   => $newReporter->id,
                        'note'         => trim($data['reason']),
                    ]);
                } else {
                    $t->forceFill(['status' => 'closed', 'closed_at' => now(), 'closed_by' => $admin->id])->save();
                    TicketEvent::record($t, TicketEvent::CLOSED, [
                        'actor_id' => $admin->id,
                        'note'     => 'Ditutup karena akun pelapor dinonaktifkan: ' . trim($data['reason']),
                        'meta'     => ['as' => 'superadmin'],
                    ]);
                }
            }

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

    /** GET /api/admin/users/{user}/open-tickets (revisi B7): jumlah tiket terbuka yang ia laporkan + rekan pengganti. */
    public function openTickets(User $user)
    {
        return response()->json(['data' => [
            'count'      => $this->openReportedTickets($user)->count(),
            'colleagues' => $this->colleagues($user)->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email])->values(),
        ]]);
    }

    /** Tiket terbuka yang dilaporkan customer ini (staf: selalu kosong). */
    private function openReportedTickets(User $user)
    {
        if ((int) $user->master_role_id !== 3) {
            return collect();
        }

        return Ticket::where('created_by', $user->id)
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->whereNull('closed_at')
            ->orderBy('id')
            ->get();
    }

    /** Rekan customer aktif satu organisasi (calon pelapor pengganti). */
    private function colleagues(User $user)
    {
        if ((int) $user->master_role_id !== 3 || !$user->organization_id) {
            return collect();
        }

        return User::where('master_role_id', 3)
            ->where('organization_id', $user->organization_id)
            ->where('id', '!=', $user->id)
            ->active()
            ->orderBy('name')
            ->get(['id', 'name', 'email']);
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
