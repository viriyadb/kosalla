<?php

namespace App\Exceptions;

use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Pesan error API yang mudah dimengerti pengguna: bukan teks SQL mentah
 * ("SQLSTATE[23505]: Unique violation ...") dan bukan teks bawaan Inggris
 * ("This action is unauthorized."). Detail aslinya tetap tercatat di log.
 *
 * Pesan khusus dari kode kita (abort(403, '...'), validasi) tidak diubah.
 */
final class FriendlyApiErrors
{
    public const DUPLICATE = 'Data ini sudah ada, jadi tidak bisa disimpan dua kali. Periksa isian yang harus unik (misalnya nomor, kode, nama, atau email).';
    public const IN_USE = 'Data ini masih terhubung dengan data lain, jadi belum bisa dihapus atau diubah. Lepaskan dulu keterkaitannya.';
    public const REQUIRED = 'Ada isian wajib yang masih kosong.';
    public const TOO_LONG = 'Ada isian yang terlalu panjang.';
    public const INVALID = 'Ada isian dengan format yang tidak valid.';
    public const SERVER = 'Terjadi gangguan di server. Coba lagi beberapa saat; bila masih terjadi, hubungi admin Viriya.';
    public const NOT_FOUND = 'Data tidak ditemukan atau sudah dihapus.';
    public const UNAUTHENTICATED = 'Sesi Anda sudah berakhir. Silakan masuk lagi.';
    public const FORBIDDEN = 'Anda tidak punya akses untuk tindakan ini.';
    public const THROTTLED = 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
    public const TOO_LARGE = 'Ukuran kiriman melebihi batas server. Perkecil file lalu coba lagi.';
    public const EXPIRED = 'Halaman sudah terlalu lama dibuka. Muat ulang halaman lalu coba lagi.';
    public const NOT_ALLOWED = 'Permintaan ini tidak didukung.';

    /** Kode SQLSTATE (PostgreSQL) → [status HTTP, pesan]. */
    private const SQLSTATE = [
        '23505' => [422, self::DUPLICATE],
        '23503' => [409, self::IN_USE],
        '23502' => [422, self::REQUIRED],
        '22001' => [422, self::TOO_LONG],
        '22003' => [422, self::INVALID],
        '22007' => [422, self::INVALID],
        '22008' => [422, self::INVALID],
        '22P02' => [422, self::INVALID],
    ];

    /** Teks bawaan Laravel/Symfony yang diganti; selain ini dianggap pesan khusus kita. */
    private const DEFAULT_TEXTS = [
        '',
        'Not Found',
        'Forbidden',
        'This action is unauthorized.',
        'Too Many Attempts.',
        'Unauthorized',
        'Page Expired',
        'CSRF token mismatch.',
        'Server Error',
        'Service Unavailable',
        'Method Not Allowed',
    ];

    public static function register(Exceptions $exceptions): void
    {
        $exceptions->render(function (Throwable $e, Request $request) {
            if (!$request->expectsJson() && !$request->is('api/*')) {
                return null;
            }

            return self::respond($e);
        });
    }

    public static function respond(Throwable $e): ?JsonResponse
    {
        if ($e instanceof ValidationException || $e instanceof HttpResponseException) {
            return null;
        }

        if ($e instanceof AuthenticationException) {
            return response()->json(['message' => self::UNAUTHENTICATED], 401);
        }

        if ($e instanceof QueryException) {
            $state = (string) ($e->errorInfo[0] ?? $e->getCode());
            if (isset(self::SQLSTATE[$state])) {
                [$status, $message] = self::SQLSTATE[$state];

                return response()->json(['message' => $message], $status);
            }
        }

        if ($e instanceof HttpExceptionInterface) {
            $status = $e->getStatusCode();
            $message = self::httpMessage($e, $status);

            return $message === null ? null : response()->json(['message' => $message], $status, $e->getHeaders());
        }

        // Error tak terduga: detail hanya untuk pengembang (APP_DEBUG=true).
        return config('app.debug') ? null : response()->json(['message' => self::SERVER], 500);
    }

    private static function httpMessage(HttpExceptionInterface $e, int $status): ?string
    {
        $text = $e->getMessage();
        $isDefault = in_array($text, self::DEFAULT_TEXTS, true)
            || str_starts_with($text, 'The route ')
            || str_contains($text, 'method is not supported')
            || str_starts_with($text, 'User does not have the right') // Spatie role/permission
            || $text === 'User is not logged in.'
            || $e->getPrevious() instanceof ModelNotFoundException;
        if (!$isDefault) {
            return null;
        }

        return match (true) {
            $status === 401 => self::UNAUTHENTICATED,
            $status === 403 => self::FORBIDDEN,
            $status === 404 => self::NOT_FOUND,
            $status === 405 => self::NOT_ALLOWED,
            $status === 413 => self::TOO_LARGE,
            $status === 419 => self::EXPIRED,
            $status === 429 => self::THROTTLED,
            $status >= 500 => self::SERVER,
            default => null,
        };
    }
}
