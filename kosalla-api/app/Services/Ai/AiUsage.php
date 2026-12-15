<?php

namespace App\Services\Ai;

use App\Models\AiUsageDaily;
use Illuminate\Support\Facades\DB;

/** Pencatat pemakaian AI (G4 §3.5): hanya hitungan, isi pertanyaan tidak pernah disimpan di sini. */
class AiUsage
{
    public const TIMEZONE = 'Asia/Jakarta';

    public function record(?int $organizationId, string $feature, bool $unanswered = false): void
    {
        $date = now(self::TIMEZONE)->toDateString();

        DB::transaction(function () use ($date, $organizationId, $feature, $unanswered) {
            // organization_id boleh null; unique index tidak menyatukan NULL di Postgres,
            // jadi cari dengan kunci baris lalu tambah.
            $row = AiUsageDaily::query()
                ->whereDate('date', $date)
                ->where('feature', $feature)
                ->when($organizationId === null,
                    fn ($q) => $q->whereNull('organization_id'),
                    fn ($q) => $q->where('organization_id', $organizationId))
                ->lockForUpdate()
                ->first()
                ?? AiUsageDaily::create([
                    'date' => $date, 'organization_id' => $organizationId, 'feature' => $feature,
                ]);

            AiUsageDaily::query()->whereKey($row->id)->update([
                'count' => DB::raw('count + 1'),
                'unanswered' => DB::raw($unanswered ? 'unanswered + 1' : 'unanswered'),
                'updated_at' => now(),
            ]);
        });
    }
}
