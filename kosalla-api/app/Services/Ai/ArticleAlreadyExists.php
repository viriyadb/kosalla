<?php

namespace App\Services\Ai;

use RuntimeException;

/** Topik sudah punya draf/artikel KB dari klik sebelumnya (G4 §4.4 "Artikel sudah ada"). */
class ArticleAlreadyExists extends RuntimeException
{
    public function __construct(public readonly int $userArticleId)
    {
        parent::__construct('Artikel sudah ada.');
    }
}
