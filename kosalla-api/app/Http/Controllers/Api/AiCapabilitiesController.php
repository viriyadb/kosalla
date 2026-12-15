<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Ai\AiGate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Fitur AI yang tersedia untuk user yang login (G4). Customer: hanya Asisten,
 * sesuai organisasinya. Staf/Admin: tidak pernah Asisten; draf/ringkasan/topik
 * menurut tombol global + fitur (cek per organisasi dilakukan per tiket).
 */
class AiCapabilitiesController extends Controller
{
    private const CUSTOMER_ROLE = 3;

    public function __invoke(Request $request, AiGate $gate): JsonResponse
    {
        $user = $request->user();

        if ((int) $user->master_role_id === self::CUSTOMER_ROLE) {
            $orgId = $user->organization_id ? (int) $user->organization_id : null;

            return response()->json([
                'assistant' => $gate->allows('assistant', $orgId),
                'draft' => false,
                'summary' => false,
                'topics' => false,
            ]);
        }

        return response()->json([
            'assistant' => false,
            'draft' => $gate->featureOn('draft'),
            'summary' => $gate->featureOn('summary'),
            'topics' => $gate->featureOn('topics'),
        ]);
    }
}
