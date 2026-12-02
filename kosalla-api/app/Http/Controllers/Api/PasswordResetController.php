<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SendPasswordResetLink;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * Lupa password (fitur 14 fase 2). Rute publik, dibatasi limiter `password-reset`
 * (10 per 15 menit per IP, lihat AppServiceProvider).
 */
class PasswordResetController extends Controller
{
    private const FORGOT_MESSAGE = 'Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim. Tautan berlaku 60 menit dan hanya bisa dipakai sekali.';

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

    /** he***@mitraagro.co.id; bagian lokal ≤ 2 huruf → a***@x.id */
    private static function maskEmail(string $email): string
    {
        [$local, $domain] = explode('@', $email, 2);
        $keep = mb_strlen($local) <= 2 ? 1 : 2;

        return mb_substr($local, 0, $keep) . '***@' . $domain;
    }
}
