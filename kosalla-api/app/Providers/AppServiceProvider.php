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
        //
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
    }
}
