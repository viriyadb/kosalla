<?php

namespace App\Services\Ai;

use RuntimeException;

/** Semua slot permintaan AI sedang dipakai (batas 2 bersamaan). */
class AiBusy extends RuntimeException
{
    public const MESSAGE = 'AI sedang sibuk, coba lagi sebentar lagi.';
}
