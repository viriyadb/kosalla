<?php

namespace App\Http\Controllers\Api;

use App\Models\AssistantConversation;
use App\Models\AssistantMessage;

/** Bentuk JSON pesan percakapan Asisten (`MessageRow`), dipakai portal & staf. */
final class AssistantMessageRows
{
    /** @return list<array<string,mixed>> */
    public static function of(AssistantConversation $c): array
    {
        return $c->messages()->get()->map(fn (AssistantMessage $m) => [
            'id' => $m->id,
            'role' => $m->role,
            'content' => $m->content,
            'sources' => $m->sources ?? [],
            'unanswered' => $m->unanswered,
            'blocked' => $m->blocked,
            'other_product' => $m->other_product,
            'feedback' => $m->feedback,
            'created_at' => $m->created_at?->toIso8601String(),
        ])->values()->all();
    }
}
