<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Paket penugasan (fitur 9): coba lagi pilih PIC untuk tiket yang menunggu.
// Butuh cron server: * * * * * php artisan schedule:run (lihat DEPLOY.md).
Schedule::command('tickets:assign-waiting')
    ->everyTenMinutes()
    // Kunci overlap kedaluwarsa 10 menit (default 24 jam bisa menahan sweep
    // seharian bila proses mati di tengah jalan).
    ->withoutOverlapping(10);

// Lonceng notifikasi (fitur 16): simpan 90 hari.
Artisan::command('inbox:prune', function () {
    $n = \Illuminate\Notifications\DatabaseNotification::where('type', \App\Services\Bell\BellService::TYPE)
        ->where('created_at', '<', now()->subDays(\App\Services\Bell\BellService::RETENTION_DAYS))
        ->delete();
    $this->info("Lonceng dihapus: {$n}");
})->purpose('Hapus notifikasi lonceng yang lebih lama dari 90 hari');

Schedule::command('inbox:prune')->dailyAt('02:00');
