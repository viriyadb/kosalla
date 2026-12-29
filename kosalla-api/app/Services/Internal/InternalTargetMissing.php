<?php

namespace App\Services\Internal;

use RuntimeException;

/** Tim tujuan tiket internal belum diatur Admin (atau sudah nonaktif). */
class InternalTargetMissing extends RuntimeException
{
    public const MESSAGE = 'Tim tujuan tiket internal belum diatur Admin.';

    public function __construct()
    {
        parent::__construct(self::MESSAGE);
    }
}
