<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\Cache;
use RuntimeException;

/** Server AI tidak bisa dihubungi, error, atau jawabannya kosong. */
class AiUnavailable extends RuntimeException
{
    public const MESSAGE = 'Asisten sedang tidak tersedia, coba lagi nanti.';

    /** Selang antar catatan untuk gangguan yang sama. */
    private const REPORT_EVERY_MINUTES = 10;

    /**
     * Catat gangguan ini ke log dan Admin → Log Error, supaya penyebabnya bisa dilihat
     * (pengguna hanya melihat pesan umum). Gangguan yang sama dicatat paling banyak
     * sekali per 10 menit, supaya server AI yang mati lama tidak membanjiri Log Error.
     */
    public function reportOnce(): void
    {
        $key = 'ai-unavailable:' . md5(explode(':', $this->getMessage())[0]);
        if (Cache::add($key, true, now()->addMinutes(self::REPORT_EVERY_MINUTES))) {
            report($this);
        }
    }
}
