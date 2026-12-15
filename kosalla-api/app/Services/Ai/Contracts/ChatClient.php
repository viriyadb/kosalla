<?php

namespace App\Services\Ai\Contracts;

interface ChatClient
{
    /**
     * @param  list<array{role:string,content:string}>  $messages
     * @param  array{max_tokens?:int,choice?:list<string>,json?:array}  $opts
     *
     * @throws \App\Services\Ai\AiUnavailable
     */
    public function complete(array $messages, array $opts = []): string;

    /** Server AI menjawab atau tidak; tidak pernah melempar. */
    public function ping(): bool;
}
