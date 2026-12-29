<?php

namespace App\Services;

use App\Models\Project;
use Illuminate\Validation\ValidationException;

/**
 * Proyek tiket customer (fitur A): organisasi yang punya proyek aktif wajib
 * memakai proyek. 0 proyek aktif → tanpa proyek (input diabaikan);
 * 1 → proyek itu (kosong diisi otomatis); 2+ → wajib salah satunya.
 */
class TicketProjectResolver
{
    public const REQUIRED_MESSAGE = 'Pilih proyek untuk tiket ini.';

    /** @throws ValidationException */
    public function resolve(int $orgId, ?int $projectId): ?Project
    {
        $active = Project::query()
            ->where('organization_id', $orgId)
            ->where('is_active', true)
            ->orderBy('id')
            ->get();

        if ($active->isEmpty()) {
            return null;
        }

        if ($projectId === null && $active->count() === 1) {
            return $active->first();
        }

        $chosen = $projectId !== null ? $active->firstWhere('id', $projectId) : null;
        if (!$chosen) {
            throw ValidationException::withMessages(['project_id' => self::REQUIRED_MESSAGE]);
        }

        return $chosen;
    }
}
