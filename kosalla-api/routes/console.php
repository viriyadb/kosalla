<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Fitur 8 Persentase upload: bersihkan lampiran sementara yang tidak jadi dikirim (> 24 jam).
// WAJIB ada cron di server (cPanel), tanpa itu jadwal ini tidak pernah jalan:
//   * * * * * cd <app>/kosalla-api && php artisan schedule:run >> /dev/null 2>&1
// withoutOverlapping: kunci di cache (CACHE_STORE), lepas sendiri setelah 60 menit kalau proses mati.
Schedule::command('uploads:purge-pending')->hourly()->withoutOverlapping(60);
