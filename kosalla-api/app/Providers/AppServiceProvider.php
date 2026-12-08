<?php

namespace App\Providers;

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
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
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
