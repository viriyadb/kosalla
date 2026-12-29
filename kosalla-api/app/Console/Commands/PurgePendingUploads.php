<?php

namespace App\Console\Commands;

use App\Models\PendingUpload;
use App\Services\PendingUploadService;
use Illuminate\Console\Command;

/**
 * Hapus lampiran sementara (fitur 8 Persentase upload) yang tidak pernah
 * ditautkan ke tiket/balasan. Dijadwalkan tiap jam di routes/console.php;
 * butuh cron `php artisan schedule:run` tiap menit di server.
 */
class PurgePendingUploads extends Command
{
    protected $signature = 'uploads:purge-pending {--hours=24 : Umur minimal lampiran sementara (jam)}';

    protected $description = 'Hapus lampiran sementara yang tidak jadi dikirim';

    public function handle(PendingUploadService $service): int
    {
        $hours = max(1, (int) $this->option('hours'));
        $cutoff = now()->subHours($hours);

        $count = 0;
        PendingUpload::where('created_at', '<', $cutoff)
            ->orderBy('id')
            ->chunkById(200, function ($uploads) use ($service, &$count) {
                foreach ($uploads as $upload) {
                    $service->delete($upload);
                    $count++;
                }
            });

        $this->info("Lampiran sementara dihapus: {$count}");

        return self::SUCCESS;
    }
}
