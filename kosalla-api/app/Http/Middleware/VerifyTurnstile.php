<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Captcha klik (fitur 8 fase 2): token Cloudflare Turnstile dari field `captcha_token`
 * diverifikasi ke siteverify sebelum controller jalan.
 * Secret kosong = pemeriksaan dilewati (supaya deploy yang lupa mengisi env tidak mengunci semua user).
 */
class VerifyTurnstile
{
    public const FAILED_MESSAGE = 'Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.';

    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('services.turnstile.secret');
        if ($secret === '') {
            Log::warning('captcha.not_configured', ['route' => $request->path()]);

            return $next($request);
        }

        $token = $request->input('captcha_token');
        if (!is_string($token) || trim($token) === '') {
            return $this->reject($request, ['missing-input-response']);
        }

        try {
            $res = Http::asForm()
                ->timeout((int) config('services.turnstile.timeout', 5))
                ->post((string) config('services.turnstile.verify_url'), [
                    'secret' => $secret,
                    'response' => $token,
                    'remoteip' => $request->ip(),
                ]);
            $body = $res->json();
        } catch (Throwable $e) {
            return $this->reject($request, ['unreachable: ' . class_basename($e)]);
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
