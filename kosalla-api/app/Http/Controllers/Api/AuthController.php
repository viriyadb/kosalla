<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\LoginRequest;
use App\Http\Requests\Profile\UpdateProfileRequest;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Rules\Password;

class AuthController extends Controller
{
    // Login Function: Authenticates the user and returns a token
    public function login(LoginRequest $request)
    {
        // Find user by email
        $user = User::where('email', $request->email)->first();

        // Check if user exists and password matches
        if (!$user || !Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Email atau kata sandi salah.'], 422);
        }

        // Nonaktifkan akun (fitur 17): dicek setelah password benar, supaya
        // tidak membocorkan email mana yang terdaftar.
        if (!$user->isActive()) {
            return response()->json(['message' => \App\Http\Middleware\EnsureUserIsActive::MESSAGE], 403);
        }

        // Generate token for the user
        $token = $user->createToken($request->device_name ?? 'api')->plainTextToken;

        // Return token and user data
        return response()->json([
            'token' => $token,
            'user' => $this->userPayload($user),
        ]);
    }

    // Logout Function: Logs the user out by deleting their token
    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();
        return response()->json(['message' => 'Logged out']);
    }

    // Me Function: Returns the authenticated user's data
    public function me(Request $request)
    {
        \Log::info('[AUTH ME]', [
            'user_id' => optional($request->user())->id,
        ]);

        if (!$request->user()) {
            return response()->json(['message' => 'Sesi Anda sudah berakhir. Silakan masuk lagi.'], 401);
        }

        return response()->json([
            'user' => $this->userPayload($request->user()),
        ]);
    }

    /**
     * ✅ Change Password (Reset Password dari Profile)
     * Request body:
     * - current_password
     * - password
     * - password_confirmation
     */
    public function changePassword(Request $request)
    {
        if (!$request->user()) {
            return response()->json(['message' => 'Sesi Anda sudah berakhir. Silakan masuk lagi.'], 401);
        }

        $validated = $request->validate([
            'current_password' => ['required', 'string'],

            // ✅ Password baru wajib policy baru + confirmed
            'password' => [
                'required',
                'string',
                'confirmed', // butuh password_confirmation
                Password::min(8)
                    ->mixedCase() // huruf besar + kecil
                    ->numbers()   // angka
                    ->symbols(),  // simbol
            ],
        ], [
            'password.confirmed' => 'Ulangan kata sandi baru tidak sama.',
        ]);

        $user = $request->user();

        // cek current password
        if (!Hash::check($validated['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['Kata sandi lama salah.'],
            ]);
        }

        // update password baru
        $user->password = Hash::make($validated['password']);
        $user->save();

        // ✅ revoke semua token (logout semua device)
        $user->tokens()->delete();

        return response()->json([
            'ok' => true,
            'message' => 'Password berhasil diubah. Silakan login ulang.',
        ]);
    }

    /**
     * ✅ Update Profil (Self-service): hanya kolom kontak.
     * Field name/email/role/org TIDAK bisa diubah lewat sini —
     * UpdateProfileRequest hanya mengizinkan 4 kolom kontak via validated().
     */
    public function updateProfile(UpdateProfileRequest $request)
    {
        $user = $request->user();
        $user->update($request->validated());

        // Output identik dengan GET /auth/me agar FE konsisten.
        return response()->json([
            'user' => $this->userPayload($user->fresh()),
        ]);
    }

    // Helper Function: Returns detailed user data including roles, permissions, etc.
    private function userPayload(User $user): array
    {
        // Pastikan relasi diload
        $user->load(['organization', 'location', 'teamGroups', 'masterRole']);

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,

            // ✅ profil kontak (self-service)
            'phone'        => $user->phone,
            'address_line' => $user->address_line,
            'city'         => $user->city,
            'postal_code'  => $user->postal_code,

            // ✅ master role (ini yang dipakai FE)
            'master_role_id' => $user->master_role_id,
            'master_role' => $user->masterRole?->name,

            'can_create'  => (bool) $user->can_create,
            'can_review'  => (bool) $user->can_review,
            'can_publish' => (bool) $user->can_publish,
            'organization_id' => $user->organization_id,

            // Paket penugasan: menu Ketersediaan PIC (fitur 10)
            'is_team_lead' => !empty(app(\App\Services\Assignment\TeamLeadScope::class)->ledTeamIds($user)),
            // Routing via PM (fitur 12): menu Distribusi Tiket
            'is_pm' => \App\Models\Project::where('pm_user_id', $user->id)->where('is_active', true)->exists(),
            // Role CEO (fitur 15)
            'is_ceo' => $user->isCeo(),
            // SLA dua arah (fitur 18): menu Penilaian SLA
            'can_see_sla' => app(\App\Services\Sla\SlaReportService::class)->canSee($user),
            // Dokumen sumber AI (G4 fitur 27): tombol unggah/ganti/hapus
            'can_manage_ai_documents' => app(\App\Services\Ai\AiDocumentAccess::class)->isManager($user),

            // optional (kalau nanti pakai spatie lagi)
            'roles' => $user->getRoleNames(),
            'permissions' => $user->getAllPermissions()->pluck('name'),

            'organization' => $user->organization,
            'location' => $user->location,

            // 👇 Mapping Pivot
            'team_groups' => $user->teamGroups->map(function ($tg) {
                return [
                    'id' => $tg->id,
                    'name' => $tg->name,
                    'code' => $tg->code,
                    'is_active' => $tg->is_active,
                    // Ambil data jabatan & status dari tabel pivot
                    'role' => $tg->pivot->role ?? null,
                    'member_active' => $tg->pivot->is_active ?? null,
                ];
            }),
        ];
    }
}
