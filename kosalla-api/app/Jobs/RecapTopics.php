<?php

namespace App\Jobs;

use App\Services\Ai\TopicRecapService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;

/** Rekap topik masalah harian di antrean `ai`, satu per satu (G4 §2, §4.4). */
class RecapTopics implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 1;

    public function __construct()
    {
        $this->onQueue('ai');
    }

    public function handle(TopicRecapService $recap): void
    {
        $recap->recap();
    }
}
