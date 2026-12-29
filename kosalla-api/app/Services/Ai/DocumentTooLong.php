<?php

namespace App\Services\Ai;

use RuntimeException;

/** Dokumen melebihi AiDocument::MAX_PAGES halaman; pembaca berhenti tanpa membaca sisanya. */
class DocumentTooLong extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('Dokumen melebihi batas halaman.');
    }
}
