<?php

namespace App\Services\Ai;

use RuntimeException;

/** Asisten tidak boleh dipakai: tombol utama/fitur/organisasi mati (G4 §3.1). */
class AssistantNotAllowed extends RuntimeException
{
    public const MESSAGE = 'Asisten tidak tersedia untuk organisasi Anda.';
}
