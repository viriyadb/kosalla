<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Ai\AiBusy;
use App\Services\Ai\AiFeatureNotAllowed;
use App\Services\Ai\AiGate;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\ArticleAlreadyExists;
use App\Services\Ai\TopicArticleService;
use App\Services\Ai\TopicQuery;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;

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

    public function article(Request $request, int $id, TopicArticleService $articles): JsonResponse
    {
        if (!$request->user()->can_create) {
            return response()->json(['message' => 'Anda belum diberi izin membuat artikel.'], 403);
        }

        try {
            $articleId = $articles->create($request->user(), $id);
        } catch (AiFeatureNotAllowed) {
            return response()->json(['message' => AiFeatureNotAllowed::MESSAGE], 403);
        } catch (ModelNotFoundException) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        } catch (ArticleAlreadyExists $e) {
            return response()->json(['message' => $e->getMessage(), 'user_article_id' => $e->userArticleId], 409);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (AiBusy) {
            return response()->json(['message' => AiBusy::MESSAGE], 429);
        } catch (AiUnavailable $e) {
            $e->reportOnce();

            return response()->json(['message' => AiUnavailable::MESSAGE], 503);
        }

        return response()->json([
            'user_article_id' => $articleId,
            'edit_url' => "/portal/manage/user-articles/{$articleId}",
        ], 201);
    }
}
