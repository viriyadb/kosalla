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
        //
    }
}
