<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use Illuminate\Http\Request;

/**
 * Pilihan proyek di form tiket baru (fitur 12 fase 2).
 *  - GET /api/portal/projects  (customer: organisasinya; staf: ?organization_id=)
 */
class PortalProjectController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $orgId = in_array((int) $user->master_role_id, [1, 2], true)
            ? (int) $request->query('organization_id')
            : (int) $user->organization_id;

        if (!$orgId) {
            return response()->json(['data' => []]);
        }

        $rows = Project::with('pm:id,name')
            ->where('organization_id', $orgId)
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $rows->map(fn (Project $p) => [
            'id'      => $p->id,
            'name'    => $p->name,
            'pm_name' => $p->pm?->name,
        ])->values()]);
    }
}
