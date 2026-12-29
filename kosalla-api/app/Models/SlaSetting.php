<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Pengaturan SLA dua arah (fitur 18 fase 2). Satu baris; belum ada baris →
 * default mockup (Viriya 4 jam, customer 3 hari, jam kerja Senin–Jumat 08.00–17.00).
 * Jam kerja, hari kerja, dan tanggal libur diatur Admin; perubahan menilai ulang giliran lama.
 */
class SlaSetting extends Model
{
    public const UNITS = ['jam', 'hari'];
    public const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5];
    public const TIMEZONE = 'Asia/Jakarta';

    private const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

    protected $fillable = [
        'viriya_value', 'viriya_unit', 'customer_value', 'customer_unit', 'business_hours',
        'work_days', 'work_start', 'work_end', 'holidays', 'updated_by', 'hold_reminder_days',
    ];

    protected $casts = [
        'viriya_value'   => 'integer',
        'customer_value' => 'integer',
        'business_hours' => 'boolean',
        'hold_reminder_days' => 'integer',
        'work_days'      => 'array',
        'holidays'       => 'array',
    ];

    protected $attributes = [
        'viriya_value'   => 4,
        'viriya_unit'    => 'jam',
        'customer_value' => 3,
        'customer_unit'  => 'hari',
        'business_hours' => true,
        'work_start'     => '08:00',
        'work_end'       => '17:00',
        'hold_reminder_days' => 1,
    ];

    /** Revisi B3: menit kerja sebelum pengingat "Masih kami kerjakan" dikirim. */
    public function holdReminderMinutes(): int
    {
        $days = max(1, (int) ($this->hold_reminder_days ?: 1));

        return $days * ($this->business_hours ? $this->minutesPerDay() : 1440);
    }

    public static function current(): self
    {
        return static::query()->orderBy('id')->first() ?? new static();
    }

    /** @return list<int> 0 = Minggu … 6 = Sabtu, terurut. */
    public function workDays(): array
    {
        $days = array_values(array_unique(array_map('intval', $this->work_days ?: self::DEFAULT_WORK_DAYS)));
        sort($days);

        return $days;
    }

    /** @return list<string> tanggal libur "Y-m-d", terurut. */
    public function holidayDates(): array
    {
        $dates = array_values(array_unique($this->holidays ?: []));
        sort($dates);

        return $dates;
    }

    public function startMinute(): int
    {
        return self::clock($this->work_start ?: '08:00');
    }

    public function endMinute(): int
    {
        return self::clock($this->work_end ?: '17:00');
    }

    /** Panjang 1 hari kerja dalam menit (dipakai untuk target bersatuan "hari"). */
    public function minutesPerDay(): int
    {
        return max(0, $this->endMinute() - $this->startMinute());
    }

    /** Target dalam menit untuk 'viriya' atau 'customer'. */
    public function targetMinutes(string $side): int
    {
        $value = (int) $this->{"{$side}_value"};
        $unit = $this->{"{$side}_unit"};
        $perDay = $this->business_hours ? $this->minutesPerDay() : 24 * 60;

        return $value * ($unit === 'hari' ? $perDay : 60);
    }

    /** "4 jam kerja", "3 hari kerja", "4 jam". */
    public function targetLabel(string $side): string
    {
        return $this->{"{$side}_value"} . ' ' . $this->{"{$side}_unit"} . ($this->business_hours ? ' kerja' : '');
    }

    /** "Senin–Jumat 08.00–17.00" atau "Senin, Rabu, Sabtu 09.00–15.30". */
    public function workHoursLabel(): string
    {
        $days = $this->workDays();
        $names = array_map(fn ($d) => self::DAY_NAMES[$d], $days);
        $consecutive = count($days) > 2 && $days === range($days[0], end($days));
        $dayText = $consecutive ? $names[0] . '–' . end($names) : implode(', ', $names);

        return $dayText . ' ' . str_replace(':', '.', $this->work_start ?: '08:00') . '–' . str_replace(':', '.', $this->work_end ?: '17:00');
    }

    private static function clock(string $hhmm): int
    {
        [$h, $m] = array_map('intval', explode(':', $hhmm) + [0, 0]);

        return $h * 60 + $m;
    }
}
