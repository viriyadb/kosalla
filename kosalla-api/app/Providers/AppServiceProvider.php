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
        // Ketersediaan PIC (fitur 10): tahap 1 semua tersedia. Tahap 2 mengganti binding ini.
        $this->app->bind(
            \App\Services\Assignment\AvailabilityChecker::class,
            \App\Services\Assignment\AlwaysAvailable::class
        );
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
