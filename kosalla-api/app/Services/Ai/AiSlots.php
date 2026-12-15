<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\Cache;

/**
 * Paling banyak 2 permintaan AI bersamaan dari Kosalla (SPEC G4 §2), supaya
 * server GPU yang dipakai bersama ROSA tidak dibanjiri. Dua cache lock bernama;
 * tidak dapat slot sampai batas tunggu habis → AiBusy.
 */
class AiSlots
{
    public const SLOTS = 2;

    public function run(callable $fn, int $waitSeconds = 10): mixed
    {
        $ttl = (int) config('ai.timeout', 60) + 30;
        $deadline = microtime(true) + $waitSeconds;

        do {
            for ($i = 0; $i < self::SLOTS; $i++) {
                $lock = Cache::lock("ai-slot-{$i}", $ttl);
                if ($lock->get()) {
                    try {
                        return $fn();
                    } finally {
                        $lock->release();
                    }
                }
            }
            if (microtime(true) >= $deadline) {
                break;
            }
            usleep(250_000);
        } while (true);

        throw new AiBusy(AiBusy::MESSAGE);
    }
}
