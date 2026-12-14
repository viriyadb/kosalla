<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Data Proyek (fitur 12 fase 2), hanya superadmin (middleware grup admin).
 *  - GET  /api/admin/projects?organization_id=
 *  - POST /api/admin/projects
 *  - PUT  /api/admin/projects/{project}
 */
class AdminProjectController extends Controller
{
    public function index(Request $request)
    {
        $q = Project::with(['organization:id,name', 'pm:id,name', 'teamGroups:id,name'])->orderBy('name');
        if ($request->filled('organization_id')) {
            $q->where('organization_id', (int) $request->query('organization_id'));
        }

        return response()->json(['data' => $q->get()->map(fn (Project $p) => $this->payload($p))->values()]);
    }

    public function store(Request $request)
    {
        $data = $this->validated($request, null);

        $project = DB::transaction(function () use ($data) {
            $p = Project::create(collect($data)->except('team_group_ids')->all());
            $p->teamGroups()->sync($data['team_group_ids']);

            return $p;
        });

        return response()->json(['message' => 'Proyek dibuat', 'data' => $this->payload($project->fresh())], 201);
    }

    public function update(Request $request, Project $project)
    {
        $data = $this->validated($request, $project);
        $oldPmId = $project->pm_user_id ? (int) $project->pm_user_id : null;
        $newPmId = $data['pm_user_id'] ? (int) $data['pm_user_id'] : null;

        $moved = DB::transaction(function () use ($project, $data, $oldPmId, $newPmId) {
            $project->update(collect($data)->except('team_group_ids')->all());
            $project->teamGroups()->sync($data['team_group_ids']);

            return $oldPmId === $newPmId ? 0 : $this->moveQueue($project, $oldPmId, $newPmId);
        });

        return response()->json(['message' => 'Proyek disimpan', 'data' => $this->payload($project->fresh()), 'moved_tickets' => $moved]);
    }

    /** Tiket antrean Distribusi Tiket proyek ini (tanpa divisi & PIC, belum ditutup). */
    private function queueQuery(int $projectId)
    {
        return \App\Models\Ticket::query()
            ->where('project_id', $projectId)
            ->whereNull('team_group_id')
            ->whereNull('assigned_to')
            ->whereNotIn('status', \App\Services\Assignment\PicPicker::CLOSED_STATUSES);
    }

    /**
     * Revisi B5: antrean ikut PM baru (dicatat + lonceng ke PM baru); PM dilepas
     * → tiket diarahkan ke divisi produk + PIC otomatis.
     */
    private function moveQueue(Project $project, ?int $oldPmId, ?int $newPmId): int
    {
        $tickets = $this->queueQuery($project->id)->orderBy('id')->get();
        $oldName = $oldPmId ? User::whereKey($oldPmId)->value('name') : null;
        $assignment = app(\App\Services\Assignment\TicketAssignmentService::class);

        foreach ($tickets as $t) {
            if ($newPmId) {
                \App\Models\TicketEvent::record($t, \App\Models\TicketEvent::PM_QUEUED, [
                    'to_user_id' => $newPmId,
                    'note'       => $oldName ? "PM proyek diganti dari {$oldName}" : "Proyek {$project->name}",
                ]);
            } else {
                $assignment->routeByProduct($t, 'PM proyek dilepas');
            }
        }

        return $tickets->count();
    }

    private function validated(Request $request, ?Project $project): array
    {
        $orgId = (int) $request->input('organization_id');

        $data = $request->validate([
            'organization_id'  => ['required', 'integer', 'exists:organizations,id'],
            'name'             => [
                'required', 'string', 'max:150',
                Rule::unique('projects', 'name')->where('organization_id', $orgId)->ignore($project?->id),
            ],
            'pm_user_id'       => ['nullable', 'integer'],
            'team_group_ids'   => ['required', 'array', 'min:1'],
            'team_group_ids.*' => ['integer', 'distinct'],
            'is_active'        => ['sometimes', 'boolean'],
        ], [
            'organization_id.required' => 'Organisasi wajib dipilih.',
            'name.required'            => 'Nama proyek wajib diisi.',
            'name.unique'              => 'Nama proyek sudah dipakai di organisasi ini.',
            'team_group_ids.required'  => 'Pilih minimal satu divisi.',
            'team_group_ids.min'       => 'Pilih minimal satu divisi.',
        ]);

        $errors = [];

        if (!empty($data['pm_user_id'])) {
            $pm = User::find($data['pm_user_id']);
            if (!$pm || !in_array((int) $pm->master_role_id, [1, 2], true)) {
                $errors['pm_user_id'] = ['PM harus staf Viriya.'];
            } elseif (!$pm->isActive()) {
                $errors['pm_user_id'] = ['Akun ini nonaktif, jadi tidak bisa menjadi PM.'];
            } elseif ($pm->isCeo()) {
                // Revisi B9b: CEO membaca & membalas, tidak mengelola antrean proyek.
                $errors['pm_user_id'] = ['CEO tidak bisa menjadi PM proyek.'];
            }
        }

        $ids = array_map('intval', $data['team_group_ids']);
        $valid = DB::table('organization_team_groups')
            ->join('team_groups', 'team_groups.id', '=', 'organization_team_groups.team_group_id')
            ->where('organization_team_groups.organization_id', $orgId)
            ->where('team_groups.is_active', true)
            ->whereIn('team_groups.id', $ids)
            ->distinct()
            ->count('team_groups.id');
        if ($valid !== count($ids)) {
            $errors['team_group_ids'] = ['Divisi harus aktif dan sudah di-attach ke organisasi proyek.'];
        }

        if ($errors) {
            throw \Illuminate\Validation\ValidationException::withMessages($errors);
        }

        $data['team_group_ids'] = $ids;
        $data['pm_user_id'] = $data['pm_user_id'] ?? null;
        $data['is_active'] = $data['is_active'] ?? true;

        return $data;
    }

    private function payload(Project $p): array
    {
        $p->loadMissing(['organization:id,name', 'pm:id,name', 'teamGroups:id,name']);

        return [
            'id'           => $p->id,
            'name'         => $p->name,
            'is_active'    => (bool) $p->is_active,
            'organization' => $p->organization ? ['id' => $p->organization->id, 'name' => $p->organization->name] : null,
            'pm'           => $p->pm ? ['id' => $p->pm->id, 'name' => $p->pm->name] : null,
            'team_groups'  => $p->teamGroups->sortBy('name')->map(fn ($t) => ['id' => $t->id, 'name' => $t->name])->values(),
            // Revisi B5: peringatan di dialog saat PM diubah.
            'waiting_count' => $this->queueQuery($p->id)->count(),
        ];
    }
}
