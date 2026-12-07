<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Fitur 8 Persentase upload: bersihkan lampiran sementara yang tidak jadi dikirim (> 24 jam).
// Butuh cron di server: * * * * * php artisan schedule:run
Schedule::command('uploads:purge-pending')->hourly();
