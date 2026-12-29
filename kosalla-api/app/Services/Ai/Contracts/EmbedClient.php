<?php

namespace App\Services\Ai\Contracts;

interface EmbedClient
{
    /**
     * @param  list<string>  $texts
     * @param  string  $purpose  `query` (pertanyaan) atau `passage` (potongan dokumen);
     *                           dipakai model embedding yang membedakannya (NVIDIA).
     * @return list<list<float>>  urutan sama dengan $texts
     *
     * @throws \App\Services\Ai\AiUnavailable
     */
    public function embed(array $texts, string $purpose = 'passage'): array;
}
