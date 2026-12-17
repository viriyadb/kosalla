<?php

namespace App\Services\Ai;

use RuntimeException;

/** Server AI tidak bisa dihubungi, error, atau jawabannya kosong. */
class AiUnavailable extends RuntimeException
{
    public const MESSAGE = 'Asisten sedang tidak tersedia, coba lagi nanti.';
}
