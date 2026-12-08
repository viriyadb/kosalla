<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Admin → Log Error: hapus error yang lebih lama dari 30 hari, tiap malam.
// Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('errorlog:prune', function () {
    $n = app(\App\Services\ErrorLogService::class)->prune();
    $this->info("Log error dihapus: {$n}");
})->purpose('Hapus log error Admin yang lebih lama dari 30 hari');

\Illuminate\Support\Facades\Schedule::command('errorlog:prune')->dailyAt('02:30')->timezone('Asia/Jakarta');
