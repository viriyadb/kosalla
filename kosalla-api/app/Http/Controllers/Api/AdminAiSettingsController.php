<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiSetting;
use App\Models\AiSettingChange;
use App\Models\AiUsageDaily;
use App\Models\Organization;
use App\Services\Ai\AiUsage;
use App\Services\Ai\Contracts\ChatClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin → Pengaturan AI (G4 fitur 22, superadmin): tombol utama, per fitur,
 * per organisasi, rekap pemakaian 7 hari, riwayat perubahan, status server AI.
 */
class AdminAiSettingsController extends Controller
{
    private const USAGE_FEATURES = ['assistant', 'draft', 'summary', 'topics', 'document'];

    public function show(): JsonResponse
    {
        return response()->json($this->payload());
    }

    public function update(Request $request): JsonResponse
    {
        $rules = collect(array_keys(AiSetting::LABELS))->mapWithKeys(fn ($f) => [$f => ['required', 'boolean']])->all();
        $data = $request->validate($rules);

        DB::transaction(function () use ($data, $request) {
            $setting = AiSetting::current();
            $before = $setting->toggles();
            foreach ($before as $field => $old) {
                $new = (bool) $data[$field];
                if ($new !== $old) {
                    AiSettingChange::create([
                        'changed_by' => $request->user()->id,
                        'scope' => $field === 'enabled' ? 'global' : 'feature',
                        'field' => $field,
                        'from' => AiSettingChange::word($old),
                        'to' => AiSettingChange::word($new),
                    ]);
                }
            }
            $setting->fill(array_map('boolval', $data) + ['updated_by' => $request->user()->id])->save();
        });

        return response()->json($this->payload());
    }

    public function updateOrganization(Request $request, Organization $organization): JsonResponse
    {
        $on = (bool) $request->validate(['ai_enabled' => ['required', 'boolean']])['ai_enabled'];

        DB::transaction(function () use ($organization, $on, $request) {
            $old = (bool) $organization->ai_enabled;
            if ($old === $on) {
                return;
            }
            $organization->forceFill(['ai_enabled' => $on])->save();
            AiSettingChange::create([
                'changed_by' => $request->user()->id,
                'scope' => 'organization',
                'organization_id' => $organization->id,
                'field' => 'ai_enabled',
                'from' => AiSettingChange::word($old),
                'to' => AiSettingChange::word($on),
            ]);
        });

        return response()->json($this->payload());
    }

    public function status(ChatClient $chat): JsonResponse
    {
        return response()->json(['ok' => $chat->ping(), 'checked_at' => now()->toIso8601String()]);
    }

    private function payload(): array
    {
        $lastOrgChange = AiSettingChange::query()
            ->with('changer:id,name')
            ->where('scope', 'organization')
            ->orderByDesc('id')
            ->get()
            ->unique('organization_id')
            ->keyBy('organization_id');

        $organizations = Organization::query()->orderBy('name')->get(['id', 'name', 'ai_enabled'])
            ->map(function (Organization $o) use ($lastOrgChange) {
                $c = $lastOrgChange->get($o->id);

                return [
                    'id' => $o->id,
                    'name' => $o->name,
                    'ai_enabled' => (bool) $o->ai_enabled,
                    'changed_by' => $c?->changer?->name,
                    'changed_at' => $c?->created_at?->toIso8601String(),
                ];
            })->values();

        $history = AiSettingChange::query()->with(['changer:id,name', 'organization:id,name'])
            ->orderByDesc('id')->limit(10)->get()
            ->map(fn (AiSettingChange $c) => [
                'at' => $c->created_at?->toIso8601String(),
                'by' => $c->changer?->name,
                'text' => $c->text(),
            ])->values();

        return [
            'settings' => AiSetting::current()->toggles(),
            'organizations' => $organizations,
            'usage' => $this->usage(),
            'history' => $history,
        ];
    }

    /** Pemakaian 7 hari terakhir (termasuk hari ini, zona Asia/Jakarta), per organisasi. */
    private function usage(): array
    {
        $from = now(AiUsage::TIMEZONE)->subDays(6)->toDateString();
        $rows = AiUsageDaily::query()
            ->whereDate('date', '>=', $from)
            ->whereNotNull('organization_id')
            ->get();
        $names = Organization::withTrashed()->whereIn('id', $rows->pluck('organization_id')->unique())->pluck('name', 'id');

        return $rows->groupBy('organization_id')->map(function ($group, $orgId) use ($names) {
            $out = ['organization_id' => (int) $orgId, 'organization' => $names[$orgId] ?? null];
            foreach (self::USAGE_FEATURES as $f) {
                $out[$f] = (int) $group->where('feature', $f)->sum('count');
            }
            $out['unanswered'] = (int) $group->sum('unanswered');

            return $out;
        })->sortBy('organization')->values()->all();
    }
}
