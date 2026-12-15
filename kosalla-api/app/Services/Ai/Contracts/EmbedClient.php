<?php

namespace App\Services\Ai\Contracts;

interface EmbedClient
{
    /**
     * @param  list<string>  $texts
     * @return list<list<float>>  urutan sama dengan $texts
     *
     * @throws \App\Services\Ai\AiUnavailable
     */
    public function embed(array $texts): array;
}
