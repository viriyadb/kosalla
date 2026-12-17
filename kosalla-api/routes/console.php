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

// Asisten AI (G4 §4.2): percakapan tanpa tiket dihapus setelah 90 hari tidak aktif.
// Yang jadi tiket tetap disimpan sebagai catatan "Sebelum tiket dibuat".
Artisan::command('assistant:prune', function () {
    $n = \App\Models\AssistantConversation::query()
        ->whereNull('ticket_id')
        ->where('updated_at', '<', now()->subDays(90))
        ->delete();
    $this->info("Percakapan Asisten dihapus: {$n}");
})->purpose('Hapus percakapan Asisten tanpa tiket yang lebih lama dari 90 hari');

Schedule::command('assistant:prune')->dailyAt('01:30')->timezone('Asia/Jakarta');

// Topik masalah terbanyak (G4 fitur 25): rekap harian 06.00 WIB di antrean `ai`.
// --sync = jalankan langsung (uji lokal / rekap manual).
Artisan::command('ai:topics {--sync}', function () {
    if ($this->option('sync')) {
        $n = app(\App\Services\Ai\TopicRecapService::class)->recap();
        $this->info("Topik ditulis: {$n}");

        return;
    }
    \App\Jobs\RecapTopics::dispatch();
    $this->info('Rekap topik masuk antrean ai.');
})->purpose('Rekap topik masalah 7 hari terakhir per organisasi × produk');

Schedule::command('ai:topics')->dailyAt('06:00')->timezone('Asia/Jakarta');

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

// Ringkasan harian tiket untuk CEO (revisi pasca-E2E B8b): tiap hari kerja 17.00 WIB,
// tidak dikirim di akhir pekan / tanggal libur pengaturan SLA. Email per tiket tetap.
// Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('tickets:ceo-digest', function () {
    $svc = app(\App\Services\CeoDigestService::class);
    if (!$svc->isWorkDay(now())) {
        $this->info('Bukan hari kerja.');
        return;
    }
    $to = app(\App\Services\NotificationRecipientService::class)->ceos()->whereNotNull('email')->values();
    if ($to->isEmpty()) {
        $this->info('Tidak ada CEO aktif.');
        return;
    }
    \Illuminate\Support\Facades\Notification::send($to, new \App\Notifications\CeoDailyDigestNotification($svc->build(now()), now()));
    $this->info('Terkirim ke ' . $to->count() . ' CEO.');
})->purpose('Email ringkasan harian tiket untuk CEO');

Schedule::command('tickets:ceo-digest')->dailyAt('17:00')->timezone('Asia/Jakarta');

// Revisi pasca-E2E B3: pengingat "Masih kami kerjakan" ke PIC + Team Lead,
// sekali per giliran, setelah batas hari kerja (diatur Admin). Tidak mengubah SLA.
// Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('tickets:hold-reminder', function () {
    $n = app(\App\Services\Sla\HoldReminderService::class)->run(now());
    $this->info("Tiket diingatkan: {$n}");
})->purpose('Lonceng pengingat tiket "Masih kami kerjakan" yang belum ada kabar');

Schedule::command('tickets:hold-reminder')->everyTenMinutes()->withoutOverlapping(10);

// Revisi pasca-E2E B6: lonceng sekali ke PM bila tiket proyek menunggu
// distribusi ≥ 2 jam kerja. Butuh cron server: * * * * * php artisan schedule:run.
Artisan::command('tickets:pm-reminder', function () {
    $n = app(\App\Services\Assignment\PmReminderService::class)->run(now());
    $this->info("Tiket antrean diingatkan: {$n}");
})->purpose('Lonceng pengingat PM untuk tiket proyek yang lama menunggu distribusi');

Schedule::command('tickets:pm-reminder')->everyTenMinutes()->withoutOverlapping(10);

// Revisi pasca-E2E R3: pindahkan lampiran tiket lama dari disk public ke disk privat.
// Jalankan sekali setelah deploy; aman diulang. File asal baru dihapus setelah
// salinan privat terverifikasi (ukuran sama).
Artisan::command('attachments:make-private', function () {
    $private = \Illuminate\Support\Facades\Storage::disk(\App\Models\TicketAttachment::DISK);
    $public = \Illuminate\Support\Facades\Storage::disk(\App\Models\TicketAttachment::LEGACY_DISK);
    $moved = $already = $missing = $failed = 0;

    \App\Models\TicketAttachment::query()->whereNotNull('path')->orderBy('id')->select(['id', 'path'])
        ->chunkById(500, function ($rows) use ($private, $public, &$moved, &$already, &$missing, &$failed) {
            foreach ($rows as $row) {
                $path = (string) $row->path;
                $inPrivate = $private->exists($path);
                $inPublic = $public->exists($path);

                if ($inPrivate) {
                    $already++;
                    // Salinan public yang tertinggal dihapus hanya bila isinya sama besar.
                    if ($inPublic && $public->size($path) === $private->size($path)) {
                        $public->delete($path);
                    }
                    continue;
                }
                if (!$inPublic) {
                    $missing++;
                    continue;
                }

                $stream = $public->readStream($path);
                $ok = $stream !== null && $private->writeStream($path, $stream);
                if (is_resource($stream)) {
                    fclose($stream);
                }
                if ($ok && $private->exists($path) && $private->size($path) === $public->size($path)) {
                    $public->delete($path);
                    $moved++;
                } else {
                    $failed++;
                    $this->error("Gagal memindahkan lampiran #{$row->id}: {$path}");
                }
            }
        });

    $this->info("Dipindah: {$moved} · Sudah privat: {$already} · Tidak ditemukan: {$missing}" . ($failed ? " · Gagal: {$failed}" : ''));

    return $failed ? 1 : 0;
})->purpose('Pindahkan lampiran tiket lama dari disk public ke penyimpanan privat');
