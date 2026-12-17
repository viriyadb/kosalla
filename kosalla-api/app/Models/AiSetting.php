<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Pengaturan AI (G4 fitur 22). Satu baris; belum ada baris → tombol utama mati,
 * semua fitur nyala (yang menentukan tetap tombol utama + organisasi).
 */
class AiSetting extends Model
{
    /** Kunci fitur → kolom. */
    public const FEATURES = [
        'assistant' => 'assistant_enabled',
        'draft' => 'draft_enabled',
        'topics' => 'topics_enabled',
        'summary' => 'summary_enabled',
    ];

    /** Nama tampil untuk riwayat & UI. */
    public const LABELS = [
        'enabled' => 'AI di Kosalla',
        'assistant_enabled' => 'Asisten',
        'draft_enabled' => 'Draf balasan',
        'topics_enabled' => 'Topik masalah',
        'summary_enabled' => 'Ringkasan',
    ];

    protected $fillable = ['enabled', 'assistant_enabled', 'draft_enabled', 'topics_enabled', 'summary_enabled', 'updated_by'];

    protected $casts = [
        'enabled' => 'boolean',
        'assistant_enabled' => 'boolean',
        'draft_enabled' => 'boolean',
        'topics_enabled' => 'boolean',
        'summary_enabled' => 'boolean',
    ];

    protected $attributes = [
        'enabled' => false,
        'assistant_enabled' => true,
        'draft_enabled' => true,
        'topics_enabled' => true,
        'summary_enabled' => true,
    ];

    public static function current(): self
    {
        return static::query()->orderBy('id')->first() ?? new static();
    }

    /** @return array<string,bool> */
    public function toggles(): array
    {
        return collect(array_keys(self::LABELS))
            ->mapWithKeys(fn ($f) => [$f => (bool) $this->{$f}])
            ->all();
    }
}
