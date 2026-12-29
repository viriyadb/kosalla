<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SendPasswordResetLink;
use App\Models\User;
use App\Notifications\PasswordChangedNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

/**
 * Lupa password (fitur 14 fase 2). Rute publik, dibatasi limiter `password-reset`
 * (10 per 15 menit per IP, lihat AppServiceProvider).
 */
class PasswordResetController extends Controller
{
    private const FORGOT_MESSAGE = 'Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim. Tautan berlaku 60 menit dan hanya bisa dipakai sekali.';
    private const INVALID_LINK_MESSAGE = 'Tautan ini sudah tidak berlaku. Minta tautan baru.';
    private const RESET_MESSAGE = 'Password sudah diganti. Silakan masuk dengan password baru.';

    /**
     * POST /auth/forgot-password
     * Tidak menyentuh tabel users di request: respons sama untuk email terdaftar atau tidak.
     */
    public function forgot(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
        ]);

        $email = $validated['email'];

        // IP dicatat supaya setelah deploy bisa dicek bahwa yang dilihat aplikasi adalah IP user, bukan IP proxy hosting.
        Log::info('password.forgot.requested', [
            'ip' => $request->ip(),
            'email' => self::maskEmail($email),
        ]);

        SendPasswordResetLink::dispatch($email);

        return response()->json(['message' => self::FORGOT_MESSAGE]);
    }

    /**
     * POST /auth/reset-password
     * Token salah, kedaluwarsa, sudah dipakai, atau email tidak ada → satu pesan yang sama.
     */
    public function reset(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'token' => ['required', 'string'],
            'password' => [
                'required',
                'string',
                'confirmed',
                PasswordRule::min(8)->mixedCase()->numbers()->symbols(),
            ],
        ], [
            'password.confirmed' => 'Konfirmasi password tidak sama.',
        ]);

        $status = Password::broker()->reset(
            [
                'email' => User::findByEmail($validated['email'])?->email ?? $validated['email'],
                'token' => $validated['token'],
                'password' => $validated['password'],
            ],
            function (User $user, string $password) {
                $user->forceFill(['password' => Hash::make($password)])
                    ->setRememberToken(Str::random(60));
                $user->save();

                // Semua perangkat keluar, sama seperti ganti password di Profil.
                $user->tokens()->delete();
                $user->notify(new PasswordChangedNotification(now()));
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => [self::INVALID_LINK_MESSAGE]]);
        }

        return response()->json(['message' => self::RESET_MESSAGE]);
    }

    /** he***@mitraagro.co.id; bagian lokal ≤ 2 huruf → a***@x.id */
    private static function maskEmail(string $email): string
    {
        [$local, $domain] = explode('@', $email, 2);
        $keep = mb_strlen($local) <= 2 ? 1 : 2;

        return mb_substr($local, 0, $keep) . '***@' . $domain;
    }
}
