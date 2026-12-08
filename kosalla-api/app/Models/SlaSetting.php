<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Pengaturan SLA dua arah (fitur 18 fase 2). Satu baris; belum ada baris →
 * default mockup (Viriya 4 jam, customer 3 hari, jam kerja).
 */
class SlaSetting extends Model
{
    public const UNITS = ['jam', 'hari'];

    /** Jam kerja: Senin–Jumat 08.00–17.00 WIB, 1 hari = 9 jam kerja. */
    public const WORK_START = 8;
    public const WORK_END = 17;
    public const TIMEZONE = 'Asia/Jakarta';

    protected $fillable = ['viriya_value', 'viriya_unit', 'customer_value', 'customer_unit', 'business_hours', 'updated_by'];

    protected $casts = [
        'viriya_value'   => 'integer',
        'customer_value' => 'integer',
        'business_hours' => 'boolean',
    ];

    protected $attributes = [
        'viriya_value'   => 4,
        'viriya_unit'    => 'jam',
        'customer_value' => 3,
        'customer_unit'  => 'hari',
        'business_hours' => true,
    ];

    public static function current(): self
    {
        return static::query()->orderBy('id')->first() ?? new static();
    }

    /** Target dalam menit untuk 'viriya' atau 'customer'. */
    public function targetMinutes(string $side): int
    {
        $value = (int) $this->{"{$side}_value"};
        $unit = $this->{"{$side}_unit"};
        $hoursPerDay = $this->business_hours ? self::WORK_END - self::WORK_START : 24;

        return $value * ($unit === 'hari' ? $hoursPerDay : 1) * 60;
    }

    /** "4 jam kerja", "3 hari kerja", "4 jam". */
    public function targetLabel(string $side): string
    {
        return $this->{"{$side}_value"} . ' ' . $this->{"{$side}_unit"} . ($this->business_hours ? ' kerja' : '');
    }
}
