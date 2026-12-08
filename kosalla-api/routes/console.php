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

// Pengingat kontrak (fitur 20): ringkasan ke superadmin tiap Senin 07.00 WIB,
// tidak dikirim kalau kosong. Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('contracts:remind', function () {
    $svc = app(\App\Services\ContractAttentionService::class);
    $rows = $svc->rows();
    if (empty($rows)) {
        $this->info('Tidak ada kontrak yang perlu ditindaklanjuti.');
        return;
    }
    // Superadmin + CEO aktif (fitur 15): akun superadmin bisa jadi tanpa kotak surat nyata.
    $to = \App\Models\User::where('master_role_id', 1)->active()->whereNotNull('email')->get()
        ->merge(app(\App\Services\NotificationRecipientService::class)->ceos()->whereNotNull('email'))
        ->unique('id')->values();
    \Illuminate\Support\Facades\Notification::send($to, new \App\Notifications\ContractReminderNotification($rows, $svc->counts($rows)));
    $this->info('Terkirim ke ' . $to->count() . ' penerima (superadmin + CEO).');
})->purpose('Email ringkasan kontrak yang perlu ditindaklanjuti');

\Illuminate\Support\Facades\Schedule::command('contracts:remind')->weeklyOn(1, '07:00')->timezone('Asia/Jakarta');

// Admin → Log Error: hapus error yang lebih lama dari 30 hari, tiap malam.
// Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('errorlog:prune', function () {
    $n = app(\App\Services\ErrorLogService::class)->prune();
    $this->info("Log error dihapus: {$n}");
})->purpose('Hapus log error Admin yang lebih lama dari 30 hari');

\Illuminate\Support\Facades\Schedule::command('errorlog:prune')->dailyAt('02:30')->timezone('Asia/Jakarta');
