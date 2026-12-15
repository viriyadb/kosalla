<?php

namespace App\Services\Ai\Contracts;

interface DocumentReader
{
    /**
     * @return list<array{page:int,text:string}>  halaman kosong dilewati
     *
     * @throws \App\Services\Ai\AiUnavailable
     */
    public function read(string $absolutePath, string $originalName): array;
}
