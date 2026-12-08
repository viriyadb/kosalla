<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Pengingat kontrak (fitur 20): ringkasan ke superadmin tiap Senin 07.00 WIB,
// tidak dikirim kalau kosong. Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('contracts:remind', function () {
    $svc = app(\App\Services\ContractAttentionService::class);
    $rows = $svc->rows();
    if (empty($rows)) {
        $this->info('Tidak ada kontrak yang perlu ditindaklanjuti.');
        return;
    }
    $admins = \App\Models\User::where('master_role_id', 1)->whereNotNull('email')->get();
    \Illuminate\Support\Facades\Notification::send($admins, new \App\Notifications\ContractReminderNotification($rows, $svc->counts($rows)));
    $this->info('Terkirim ke ' . $admins->count() . ' superadmin.');
})->purpose('Email ringkasan kontrak yang perlu ditindaklanjuti');

\Illuminate\Support\Facades\Schedule::command('contracts:remind')->weeklyOn(1, '07:00')->timezone('Asia/Jakarta');
