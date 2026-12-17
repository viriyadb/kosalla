<?php

namespace App\Services\Ai;

use App\Models\AiSetting;
use App\Models\Organization;

/**
 * Satu-satunya tempat yang memutuskan apakah fitur AI boleh jalan (SPEC G4 §3.1):
 * tombol utama + tombol fitur + organisasi, ketiganya nyala.
 */
class AiGate
{
    public function featureOn(string $feature): bool
    {
        $column = AiSetting::FEATURES[$feature] ?? null;
        if ($column === null) {
            return false;
        }
        $s = AiSetting::current();

        return (bool) $s->enabled && (bool) $s->{$column};
    }

    public function allows(string $feature, ?int $organizationId): bool
    {
        if ($organizationId === null || !$this->featureOn($feature)) {
            return false;
        }

        return (bool) Organization::query()->whereKey($organizationId)->value('ai_enabled');
    }
}
