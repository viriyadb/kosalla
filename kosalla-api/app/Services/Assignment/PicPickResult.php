<?php

namespace App\Services\Assignment;

use App\Models\User;

/** Hasil PicPicker::pick(). $user null = tidak ada kandidat tersedia (tiket menunggu). */
final class PicPickResult
{
    /**
     * @param  array<int, array<string,mixed>>  $candidates  snapshot kandidat (lihat PicPicker::candidates)
     */
    public function __construct(
        public readonly int $teamGroupId,
        public readonly ?User $user,
        public readonly array $candidates,
        public readonly string $note,
    ) {}
}
