<?php

namespace App\Exceptions;

use App\Http\Middleware\EnsureUserIsActive;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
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
    /** Kode 401 untuk token milik akun nonaktif (revisi T15). */
    public const INACTIVE_CODE = 'account_inactive';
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

    /** Atribut request tempat kode error disimpan antara report dan render. */
    private const REF_ATTR = 'friendly_error_ref';
    private const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public static function register(Exceptions $exceptions): void
    {
        // Satu entri log per error, diawali ringkasan: kode, lokasi di kode kita,
        // halaman, dan user. Jejak lengkap tetap ada di konteks 'exception'.
        $exceptions->report(function (Throwable $e) {
            if (self::badIdInUrl($e)) {
                return false; // dijawab 404 biasa, bukan gangguan server
            }

            $ref = self::newRef();
            if (!app()->runningInConsole() || app()->runningUnitTests()) {
                request()->attributes->set(self::REF_ATTR, $ref);
            }
            $context = self::logContext($e, $ref);
            $message = sprintf('[%s] %s di %s — %s — %s', $ref, class_basename($e), $context['lokasi'], $context['halaman'], $e->getMessage());
            Log::error($message, $context);
            // Juga ke Admin → Log Error (error server + database, 30 hari).
            app(\App\Services\ErrorLogService::class)->record($e, $context, $context['user_id']);

            return false; // sudah dicatat; jangan dicatat dua kali oleh logger bawaan
        });

        $exceptions->render(function (Throwable $e, Request $request) {
            if (!$request->expectsJson() && !$request->is('api/*')) {
                return null;
            }

            return self::respond($e);
        });
    }

    /**
     * ID di URL yang bukan angka/UUID sah (mis. /tickets/abc) membuat PostgreSQL menolak
     * query pencarian datanya (22P02). Itu sama saja dengan "data tidak ada", bukan
     * gangguan server. Hanya berlaku bila nilai yang ditolak memang berasal dari URL.
     */
    private static function badIdInUrl(Throwable $e): bool
    {
        if (!$e instanceof QueryException || (string) ($e->errorInfo[0] ?? $e->getCode()) !== '22P02') {
            return false;
        }
        $route = request()->route();
        if (!$route instanceof \Illuminate\Routing\Route || !$route->hasParameters()) {
            return false;
        }
        $fromUrl = array_filter($route->originalParameters(), fn ($v) => is_string($v) && !ctype_digit($v));
        $rejected = array_map('strval', array_filter($e->getBindings(), 'is_scalar'));

        return array_intersect($rejected, $fromUrl) !== [];
    }

    /** Token bearer permintaan ini ada, dan pemiliknya akun yang dinonaktifkan. */
    private static function bearerOfInactiveUser(): bool
    {
        $plain = request()->bearerToken();
        if (!$plain) {
            return false;
        }
        $owner = \Laravel\Sanctum\PersonalAccessToken::findToken($plain)?->tokenable;

        return $owner !== null && method_exists($owner, 'isActive') && !$owner->isActive();
    }

    public static function respond(Throwable $e): ?JsonResponse
    {
        if ($e instanceof ValidationException || $e instanceof HttpResponseException) {
            return null;
        }

        if ($e instanceof AuthenticationException) {
            // Revisi T15: token milik akun yang dinonaktifkan → pesan khusus, supaya
            // FE bisa menampilkan "akun dinonaktifkan", bukan "sesi berakhir".
            if (self::bearerOfInactiveUser()) {
                return response()->json(['message' => EnsureUserIsActive::MESSAGE, 'code' => self::INACTIVE_CODE], 401);
            }

            return response()->json(['message' => self::UNAUTHENTICATED], 401);
        }

        if (self::badIdInUrl($e)) {
            return response()->json(['message' => self::NOT_FOUND], 404);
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

            if ($message === self::SERVER) {
                return self::serverError($status);
            }

            return $message === null ? null : response()->json(['message' => $message], $status, $e->getHeaders());
        }

        // Error tak terduga: detail hanya untuk pengembang (APP_DEBUG=true).
        return config('app.debug') ? null : self::serverError(500);
    }

    /** Pesan server + kode error yang sama dengan di log, supaya laporan pengguna mudah dicari. */
    private static function serverError(int $status): JsonResponse
    {
        $ref = request()->attributes->get(self::REF_ATTR);
        if (!$ref) {
            return response()->json(['message' => self::SERVER], $status);
        }

        return response()->json(['message' => self::SERVER . " (kode: {$ref})", 'ref' => $ref], $status);
    }

    private static function newRef(): string
    {
        $ref = '';
        for ($i = 0; $i < 6; $i++) {
            $ref .= self::REF_CHARS[random_int(0, strlen(self::REF_CHARS) - 1)];
        }

        return $ref;
    }

    /**
     * Konteks log: lokasi = baris pertama di kode kita (bukan vendor), halaman,
     * user, dan nama isian saja (nilainya tidak dicatat: bisa berisi password/isi tiket).
     */
    private static function logContext(Throwable $e, string $ref): array
    {
        $context = ['ref' => $ref, 'lokasi' => self::location($e)];

        if (app()->runningInConsole() && !app()->runningUnitTests()) {
            $context['halaman'] = 'artisan ' . implode(' ', array_slice($_SERVER['argv'] ?? [], 1));
            $context['user'] = '-';
            $context['user_id'] = null;
            $context['isian'] = [];
        } else {
            $request = request();
            $user = $request->user();
            $context['halaman'] = $request->method() . ' /' . ltrim($request->path(), '/');
            $context['user'] = $user ? "#{$user->id} {$user->email}" : 'tamu';
            $context['user_id'] = $user?->id;
            $context['isian'] = array_keys($request->except(['_token']));
        }

        $context['exception'] = $e;

        return $context;
    }

    /** "app/Http/Controllers/Api/ContractController.php:36" — baris pertama di luar vendor. */
    private static function location(Throwable $e): string
    {
        $base = str_replace('\\', '/', base_path()) . '/';
        $frames = array_merge([['file' => $e->getFile(), 'line' => $e->getLine()]], $e->getTrace());

        foreach ($frames as $f) {
            $file = str_replace('\\', '/', $f['file'] ?? '');
            if ($file !== '' && str_starts_with($file, $base) && !str_starts_with($file, $base . 'vendor/')) {
                return substr($file, strlen($base)) . ':' . ($f['line'] ?? '?');
            }
        }

        $file = str_replace('\\', '/', $e->getFile());

        return (str_starts_with($file, $base) ? substr($file, strlen($base)) : $file) . ':' . $e->getLine();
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
