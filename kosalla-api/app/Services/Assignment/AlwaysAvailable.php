<?php

namespace App\Services\Assignment;

use Carbon\CarbonInterface;

/** Tahap 1: belum ada data ketersediaan, semua anggota dianggap tersedia. */
class AlwaysAvailable implements AvailabilityChecker
{
    public function unavailable(array $userIds, CarbonInterface $at): array
    {
        return [];
    }
}
