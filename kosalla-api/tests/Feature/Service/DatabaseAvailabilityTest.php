<?php

namespace Tests\Feature\Service;

use App\Models\User;
use App\Models\UserUnavailability;
use App\Services\Assignment\AvailabilityChecker;
use App\Services\Assignment\DatabaseAvailability;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

/** Ketersediaan PIC (fitur 10): siapa yang tidak tersedia pada suatu waktu. */
class DatabaseAvailabilityTest extends ApiTestCase
{
    private function away(User $u, string $until, string $reason = 'Cuti', array $attrs = []): UserUnavailability
    {
        return UserUnavailability::create(array_merge([
            'user_id'    => $u->id,
            'until_date' => $until,
            'reason'     => $reason,
        ], $attrs));
    }

    private function checker(): AvailabilityChecker
    {
        return app(AvailabilityChecker::class);
    }

    public function test_binding_reads_the_database(): void
    {
        $this->assertInstanceOf(DatabaseAvailability::class, $this->checker());
    }

    public function test_unavailable_through_the_last_day_in_jakarta_time_then_available_again(): void
    {
        $dimas = $this->userWithRole('viriyastaff');
        $sari = $this->userWithRole('viriyastaff');
        $this->away($dimas, '2026-11-28');

        // 28 Nov 23.30 WIB = 28 Nov 16.30 UTC: masih tidak tersedia.
        $lastEvening = Carbon::parse('2026-11-28 16:30:00', 'UTC');
        $this->assertSame([$dimas->id => 'Cuti s.d. 28 Nov'], $this->checker()->unavailable([$dimas->id, $sari->id], $lastEvening));

        // 29 Nov 00.30 WIB = 28 Nov 17.30 UTC: tanggal sudah lewat di Jakarta.
        $nextDay = Carbon::parse('2026-11-28 17:30:00', 'UTC');
        $this->assertSame([], $this->checker()->unavailable([$dimas->id], $nextDay));
    }

    public function test_ended_period_counts_as_available_and_month_is_indonesian(): void
    {
        $a = $this->userWithRole('viriyastaff');
        $b = $this->userWithRole('viriyastaff');
        $this->away($a, '2026-12-02', 'Sakit');
        $this->away($b, '2026-12-10', 'Dinas luar', ['ended_at' => now()]);

        $at = Carbon::parse('2026-12-01 02:00:00', 'UTC');
        $this->assertSame([$a->id => 'Sakit s.d. 2 Des'], $this->checker()->unavailable([$a->id, $b->id], $at));
    }

    public function test_empty_input_returns_nothing(): void
    {
        $this->assertSame([], $this->checker()->unavailable([], now()));
    }
}
