<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Ai\AiFeatureNotAllowed;
use App\Services\Ai\AiGate;
use App\Services\Ai\TopicQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Topik masalah terbanyak (G4 fitur 25) untuk staf/Admin: daftar sesuai organisasi
 * yang terlihat + "✦ Buat artikel KB". Customer tidak pernah melihat (middleware).
 */
class AiTopicController extends Controller
{
    public function __construct(private AiGate $gate, private TopicQuery $topics) {}

    public function index(Request $request): JsonResponse
    {
        if (!$this->gate->featureOn('topics')) {
            return response()->json(['message' => AiFeatureNotAllowed::MESSAGE], 403);
        }

        return response()->json($this->topics->visible($request->user(), (int) $request->query('limit', 50)));
    }
}
