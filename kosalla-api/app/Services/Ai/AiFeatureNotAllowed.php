<?php

namespace App\Services\Ai;

use RuntimeException;

/** Fitur AI staf (draf/ringkasan) mati untuk organisasi tiket (G4 §3.1). */
class AiFeatureNotAllowed extends RuntimeException
{
    public const MESSAGE = 'Fitur AI tidak tersedia untuk organisasi tiket ini.';
}
