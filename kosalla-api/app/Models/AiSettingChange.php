<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Riwayat nyala/mati AI (G4 fitur 22). scope: global | feature | organization;
 * from/to: 'nyala' | 'mati'.
 */
class AiSettingChange extends Model
{
    protected $fillable = ['changed_by', 'scope', 'organization_id', 'field', 'from', 'to'];

    public static function word(bool $on): string
    {
        return $on ? 'nyala' : 'mati';
    }

    public function changer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class)->withTrashed();
    }

    /** Kalimat siap tampil, mis. "Draf balasan: nyala → mati". */
    public function text(): string
    {
        $name = $this->scope === 'organization'
            ? ($this->organization?->name ?? 'Organisasi #' . $this->organization_id)
            : (AiSetting::LABELS[$this->field] ?? $this->field);

        return "{$name}: {$this->from} → {$this->to}";
    }
}
