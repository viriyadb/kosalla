<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Ketersediaan PIC (fitur 10): periode "tidak tersedia s.d. tanggal" dari database.
        $this->app->bind(
            \App\Services\Assignment\AvailabilityChecker::class,
            \App\Services\Assignment\DatabaseAvailability::class
        );

        // Fitur AI G4: server AI sungguhan (http) atau palsu (fake), dibaca saat di-resolve.
        // Versi palsu singleton supaya test bisa menyetel jawabannya.
        $this->app->singleton(\App\Services\Ai\Fake\FakeChatClient::class);
        $this->app->singleton(\App\Services\Ai\Fake\FakeEmbedClient::class);
        $this->app->singleton(\App\Services\Ai\Fake\FakeDocumentReader::class);
        $ai = [
            \App\Services\Ai\Contracts\ChatClient::class => [\App\Services\Ai\Http\HttpChatClient::class, \App\Services\Ai\Fake\FakeChatClient::class],
            \App\Services\Ai\Contracts\EmbedClient::class => [\App\Services\Ai\Http\HttpEmbedClient::class, \App\Services\Ai\Fake\FakeEmbedClient::class],
            \App\Services\Ai\Contracts\DocumentReader::class => [\App\Services\Ai\Http\HttpDocumentReader::class, \App\Services\Ai\Fake\FakeDocumentReader::class],
        ];
        foreach ($ai as $abstract => [$http, $fake]) {
            $this->app->bind($abstract, function ($app) use ($abstract, $http, $fake) {
                $useHttp = config('ai.driver') === 'http';
                // Tanpa AI_DOCLING_URL (mis. uji lokal dengan provider NVIDIA): pembaca dokumen palsu.
                if ($abstract === \App\Services\Ai\Contracts\DocumentReader::class && (string) config('ai.docling_url') === '') {
                    $useHttp = false;
                }

                return $app->make($useHttp ? $http : $fake);
            });
        }
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Lupa password + reset password: 10 permintaan per 15 menit per IP (bucket bersama kedua rute).
        RateLimiter::for('password-reset', function (Request $request) {
            return Limit::perMinutes(15, 10)
                ->by($request->ip())
                ->response(function (Request $request, array $headers) {
                    $minutes = max(1, (int) ceil(((int) ($headers['Retry-After'] ?? 60)) / 60));

                    return response()->json([
                        'message' => "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam {$minutes} menit.",
                    ], 429, $headers);
                });
        });

        // Lonceng notifikasi (fitur 16): tiap kejadian riwayat tiket bisa
        // membunyikan lonceng penerima yang terarah.
        \App\Models\TicketEvent::created(
            fn (\App\Models\TicketEvent $event) => app(\App\Services\Bell\BellService::class)->fromEvent($event)
        );

        // Nonaktifkan akun (fitur 17): token milik akun nonaktif tidak sah.
        \Laravel\Sanctum\Sanctum::authenticateAccessTokensUsing(
            fn ($token, bool $isValid) => $isValid && (!method_exists($token->tokenable, 'isActive') || $token->tokenable->isActive())
        );
    }
}
