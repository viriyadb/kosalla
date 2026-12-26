<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Sleep;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Captcha klik (fitur 8 fase 2): token Google reCAPTCHA v2 dari field `captcha_token`
 * diverifikasi ke siteverify sebelum controller jalan.
 * Secret kosong = pemeriksaan dilewati (supaya deploy yang lupa mengisi env tidak mengunci semua user).
 */
class VerifyCaptcha
{
    public const FAILED_MESSAGE = 'Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.';

    /** Berapa kali menghubungi Google bila sambungannya gagal, dan jeda di antaranya. */
    private const ATTEMPTS = 2;
    private const RETRY_DELAY_MS = 200;

    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('services.captcha.secret');
        if ($secret === '') {
            Log::warning('captcha.not_configured', ['route' => $request->path()]);

            return $next($request);
        }

        $token = $request->input('captcha_token');
        if (!is_string($token) || trim($token) === '') {
            return $this->reject($request, ['missing-input-response']);
        }

        // Sambungan ke Google yang putus sesaat dicoba sekali lagi. Yang diulang HANYA
        // kegagalan sambungan: jawaban "tidak valid" dari Google langsung ditolak, dan
        // kalau dua kali tetap tidak tersambung, login tetap ditolak (tidak pernah lolos
        // tanpa jawaban Google). Token yang ternyata sudah sampai di percobaan pertama
        // akan dijawab "timeout-or-duplicate", jadi ditolak seperti sebelumnya.
        for ($attempt = 1; ; $attempt++) {
            try {
                $res = Http::asForm()
                    ->timeout((int) config('services.captcha.timeout', 5))
                    ->post((string) config('services.captcha.verify_url'), [
                        'secret' => $secret,
                        'response' => $token,
                        'remoteip' => $request->ip(),
                    ]);
                $body = $res->json();
                break;
            } catch (ConnectionException $e) {
                if ($attempt >= self::ATTEMPTS) {
                    return $this->reject($request, ['unreachable: ' . class_basename($e)]);
                }
                Sleep::for(self::RETRY_DELAY_MS)->milliseconds();
            } catch (Throwable $e) {
                return $this->reject($request, ['unreachable: ' . class_basename($e)]);
            }
        }

        if (!is_array($body) || ($body['success'] ?? false) !== true) {
            $codes = is_array($body) ? ($body['error-codes'] ?? []) : ['bad-response: ' . $res->status()];

            return $this->reject($request, (array) $codes);
        }

        return $next($request);
    }

    private function reject(Request $request, array $codes): Response
    {
        // Token dan secret sengaja tidak dicatat.
        Log::info('captcha.failed', ['ip' => $request->ip(), 'route' => $request->path(), 'codes' => $codes]);

        return response()->json(['message' => self::FAILED_MESSAGE], 422);
    }
}
