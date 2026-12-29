<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Riwayat perubahan pengaturan SLA (revisi pasca-E2E B12).
 * `changes` = list {field, label, from, to}; `label` kalimat siap tampil.
 */
class SlaSettingChange extends Model
{
    private const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

    protected $fillable = ['changed_by', 'changes'];

    protected $casts = ['changes' => 'array'];

    public function changer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }

    /** Nilai pengaturan yang dibandingkan (urutan = urutan kalimat). */
    public static function snapshot(SlaSetting $set): array
    {
        return [
            'viriya_value'       => (int) $set->viriya_value,
            'viriya_unit'        => $set->viriya_unit,
            'customer_value'     => (int) $set->customer_value,
            'customer_unit'      => $set->customer_unit,
            'business_hours'     => (bool) $set->business_hours,
            'work_days'          => $set->workDays(),
            'work_start'         => $set->work_start ?: '08:00',
            'work_end'           => $set->work_end ?: '17:00',
            'holidays'           => $set->holidayDates(),
            'hold_reminder_days' => (int) ($set->hold_reminder_days ?: 1),
        ];
    }

    /**
     * Kalimat per bidang yang berubah, mis. "Target Viriya: 4 jam → 8 jam".
     *
     * @return list<array{field:string,label:string,from:string,to:string}>
     */
    public static function describe(array $before, array $after): array
    {
        $fmt = [
            'viriya'   => fn ($s) => "{$s['viriya_value']} {$s['viriya_unit']}",
            'customer' => fn ($s) => "{$s['customer_value']} {$s['customer_unit']}",
            'mode'     => fn ($s) => $s['business_hours'] ? 'Jam kerja' : '24 jam',
            'days'     => fn ($s) => self::days($s['work_days']),
            'hours'    => fn ($s) => str_replace(':', '.', $s['work_start']) . '–' . str_replace(':', '.', $s['work_end']),
            'holidays' => fn ($s) => (string) count($s['holidays']),
            'hold'     => fn ($s) => (string) $s['hold_reminder_days'],
        ];
        $names = [
            'viriya' => 'Target Viriya', 'customer' => 'Target customer', 'mode' => 'Cara menghitung',
            'days' => 'Hari kerja', 'hours' => 'Jam kerja', 'holidays' => 'Hari libur', 'hold' => 'Pengingat',
        ];
        $suffix = ['holidays' => ' tanggal', 'hold' => ' hari kerja'];

        $out = [];
        foreach ($fmt as $field => $f) {
            // Hari libur dibandingkan isinya, bukan hanya jumlahnya.
            $changed = $field === 'holidays'
                ? array_values((array) $before['holidays']) !== array_values((array) $after['holidays'])
                : $f($before) !== $f($after);
            if (!$changed) {
                continue;
            }
            $from = $f($before);
            $to = $f($after);
            $out[] = ['field' => $field, 'label' => "{$names[$field]}: {$from} → {$to}" . ($suffix[$field] ?? ''), 'from' => $from, 'to' => $to];
        }

        return $out;
    }

    private static function days(array $days): string
    {
        $days = array_values(array_map('intval', $days));
        sort($days);
        if (empty($days)) {
            return '-';
        }
        $names = array_map(fn ($d) => self::DAY_SHORT[$d], $days);

        return count($days) > 2 && $days === range($days[0], end($days))
            ? $names[0] . '–' . end($names)
            : implode(', ', $names);
    }
}
