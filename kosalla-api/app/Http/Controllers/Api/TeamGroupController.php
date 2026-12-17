<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\TeamGroup\StoreTeamGroupRequest;
use App\Http\Requests\TeamGroup\UpdateTeamGroupRequest;
use App\Models\TeamGroup;
use Illuminate\Support\Facades\DB;

class TeamGroupController extends Controller
{
    public function index()
    {
        return TeamGroup::with('organization:id,name')->latest()->paginate(50);
    }

    public function store(StoreTeamGroupRequest $request)
    {
        $tg = DB::transaction(function () use ($request) {
            $isTarget = $request->boolean('is_internal_target');
            if ($isTarget) {
                $this->releaseInternalTarget();
            }

            return TeamGroup::create([
                'name'               => $request->name,
                'code'               => $request->code,
                'is_active'          => $request->boolean('is_active', true),
                'organization_id'    => $request->organization_id ?? null,
                'handles_category'   => $request->handles_category ?? null,
                'is_internal_target' => $isTarget,
            ]);
        });

        return response()->json($tg->load('organization:id,name'), 201);
    }

    /**
     * Tim tujuan tiket internal hanya satu: menandai satu tim melepas penanda
     * tim lain (kecuali $keepId).
     */
    private function releaseInternalTarget(?int $keepId = null): void
    {
        TeamGroup::query()
            ->where('is_internal_target', true)
            ->when($keepId, fn ($q) => $q->where('id', '!=', $keepId))
            ->update(['is_internal_target' => false]);
    }

    public function show(TeamGroup $teamGroup)
    {
        return $teamGroup->load('organization:id,name');
    }

    public function update(UpdateTeamGroupRequest $request, TeamGroup $teamGroup)
    {
        DB::transaction(function () use ($request, $teamGroup) {
            if ($request->boolean('is_internal_target')) {
                $this->releaseInternalTarget($teamGroup->id);
            }
            $teamGroup->update($request->validated());
        });

        return $teamGroup->fresh()->load('organization:id,name');
    }

    public function destroy(TeamGroup $teamGroup)
    {
        $teamGroup->delete();
        return response()->json(['message' => 'Team group deleted']);
    }
}
