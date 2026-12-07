<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Periode "tidak tersedia s.d. tanggal" seorang staf (fitur 10 fase 2).
 * until_date termasuk hari itu; dihitung dengan tanggal Asia/Jakarta.
 */
class UserUnavailability extends Model
{
    public const REASONS = ['Cuti', 'Sakit', 'Dinas luar', 'Lainnya'];

    public const TIMEZONE = 'Asia/Jakarta';

    protected $fillable = ['user_id', 'until_date', 'reason', 'note', 'created_by', 'ended_at', 'ended_by'];

    protected $casts = [
        'until_date' => 'date:Y-m-d',
        'ended_at'   => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Periode yang berlaku pada $at: belum diakhiri dan tanggalnya belum lewat (WIB). */
    public function scopeActiveAt(Builder $q, ?CarbonInterface $at = null): Builder
    {
        $day = Carbon::instance($at ?? Carbon::now())->setTimezone(self::TIMEZONE)->toDateString();

        return $q->whereNull('ended_at')->whereDate('until_date', '>=', $day);
    }

    /** Label status, mis. "Cuti s.d. 28 Nov". */
    public function label(): string
    {
        return $this->reason . ' s.d. ' . Carbon::parse($this->until_date->toDateString())->locale('id')->translatedFormat('j M');
    }
}
