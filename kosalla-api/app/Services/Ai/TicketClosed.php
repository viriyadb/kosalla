<?php

namespace App\Services\Ai;

use RuntimeException;

/** Draf balasan diminta untuk tiket yang sudah ditutup. */
class TicketClosed extends RuntimeException
{
    public const MESSAGE = 'Tiket ini sudah ditutup, draf balasan tidak bisa dibuat.';
}
