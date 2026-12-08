<?php

namespace App\Services\Assignment;

use Carbon\CarbonInterface;

/**
 * Titik sambung ketersediaan PIC (fitur 10, tahap 2).
 *
 * PicPicker melewati user yang dikembalikan di sini. Tahap 1 memakai
 * AlwaysAvailable; tahap 2 cukup membuat implementasi yang membaca data
 * "tidak tersedia s.d. tanggal" lalu mengikatnya di AppServiceProvider.
 */
interface AvailabilityChecker
{
    /**
     * User yang TIDAK tersedia pada $at.
     *
     * @param  array<int,int>  $userIds
     * @return array<int,string> map user_id => label status (mis. "Cuti s.d. 28 Nov")
     */
    public function unavailable(array $userIds, CarbonInterface $at): array;
}
