<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TicketStatsService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Statistik tiket (fitur 19 fase 2), dashboard Admin (superadmin).
 *  - GET /api/admin/ticket-stats?organization_id=&range=&from=&to=&product_id=
 */
class AdminTicketStatsController extends Controller
{
    public function index(Request $request, TicketStatsService $stats)
    {
        $data = $request->validate([
            'organization_id' => ['nullable', 'integer'],
            'range'           => ['nullable', Rule::in(['d30', 'm6', 'm12', 'all', 'custom'])],
            'from'            => ['nullable', 'date_format:Y-m-d'],
            'to'              => ['nullable', 'date_format:Y-m-d'],
            'product_id'      => ['nullable', 'integer', 'min:0'],
        ]);

        return response()->json($stats->build(
            isset($data['organization_id']) ? (int) $data['organization_id'] : null,
            $data['range'] ?? 'd30',
            $data['from'] ?? null,
            $data['to'] ?? null,
            array_key_exists('product_id', $data) && $data['product_id'] !== null ? (int) $data['product_id'] : null,
        ));
    }
}
