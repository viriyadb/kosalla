<?php

namespace App\Services;

use App\Models\Contract;
use Carbon\CarbonImmutable;

/**
 * Pengingat kontrak untuk Admin (fitur 20 fase 2). Per organisasi memakai
 * kontrak dengan tanggal akhir paling akhir (terminated diabaikan), jadi
 * organisasi yang sudah punya kontrak pengganti tidak muncul.
 */
class ContractAttentionService
{
    public const TZ = 'Asia/Jakarta';
    public const SOON_DAYS = 30;
    public const FOLLOWUPS = [
        'contacted'    => 'Sudah dihubungi',
        'waiting_po'   => 'Menunggu PO atau dokumen',
        'not_renewing' => 'Customer tidak memperpanjang',
        'other'        => 'Lainnya',
    ];

    /** @return array<int, array<string,mixed>> urut tanggal akhir paling awal */
    public function rows(): array
    {
        $today = CarbonImmutable::now(self::TZ)->startOfDay();

        $latest = Contract::query()
            ->with(['organization:id,name', 'followupBy:id,name'])
            ->where('status', '!=', 'terminated')
            ->orderByDesc('end_date')
            ->orderByDesc('id')
            ->get()
            ->unique('organization_id');

        return $latest
            ->map(function (Contract $c) use ($today) {
                $end = CarbonImmutable::parse($c->end_date->toDateString(), self::TZ)->startOfDay();
                $days = (int) $today->diffInDays($end, false);
                $group = $days < 0 ? 'expired'
                    : ($days <= self::SOON_DAYS ? 'soon'
                    : ($days <= (int) $c->reminder_days_before_end ? 'reminder' : null));

                return $group === null ? null : [
                    'contract_id'     => $c->id,
                    'contract_number' => $c->contract_number,
                    'organization'    => ['id' => $c->organization_id, 'name' => $c->organization?->name],
                    'start_date'      => $c->start_date?->toDateString(),
                    'end_date'        => $end->toDateString(),
                    'days_left'       => $days,
                    'group'           => $group,
                    'reminder_days'   => (int) $c->reminder_days_before_end,
                    'followup_status' => $c->followup_status,
                    'followup_label'  => $c->followup_status ? self::FOLLOWUPS[$c->followup_status] ?? null : null,
                    'followup_note'   => $c->followup_note,
                    'followup_at'     => $c->followup_at?->toISOString(),
                    'followup_by'     => $c->followupBy?->name,
                ];
            })
            ->filter()
            ->sortBy(fn ($r) => [$r['end_date'], $r['contract_id']])
            ->values()
            ->all();
    }

    /** @return array{expired:int,soon:int,reminder:int,total:int} */
    public function counts(array $rows): array
    {
        $by = array_count_values(array_column($rows, 'group'));

        return [
            'expired'  => $by['expired'] ?? 0,
            'soon'     => $by['soon'] ?? 0,
            'reminder' => $by['reminder'] ?? 0,
            'total'    => count($rows),
        ];
    }
}
