<?php

namespace App\Services\Assignment;

use App\Models\UserUnavailability;
use Carbon\CarbonInterface;

/** Ketersediaan PIC (fitur 10): dibaca dari tabel user_unavailabilities. */
class DatabaseAvailability implements AvailabilityChecker
{
    public function unavailable(array $userIds, CarbonInterface $at): array
    {
        if (empty($userIds)) {
            return [];
        }

        return UserUnavailability::query()
            ->whereIn('user_id', $userIds)
            ->activeAt($at)
            ->orderBy('id')
            ->get()
            ->mapWithKeys(fn (UserUnavailability $u) => [(int) $u->user_id => $u->label()])
            ->all();
    }
}
