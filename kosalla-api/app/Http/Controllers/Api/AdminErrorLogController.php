<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ErrorLog;
use App\Services\ErrorLogService;
use Illuminate\Http\Request;

/**
 * Admin → Log Error (superadmin):
 *  - GET /api/admin/error-logs            ?days=1|7|30&q=&kind=server|database&page=
 *  - GET /api/admin/error-logs/{id}       detail + jejak
 *  - GET /api/admin/error-logs/download   .txt hasil filter (atau ?id=)
 *  - GET /api/admin/error-logs/raw        ?date=YYYY-MM-DD, log mentah tanggal itu
 */
class AdminErrorLogController extends Controller
{
    public function __construct(private ErrorLogService $logs) {}

    public function index(Request $request)
    {
        $filtered = $this->filtered($request);
        $page = $filtered->clone()->paginate(50, ['id', 'ref', 'kind', 'class', 'message', 'location', 'page', 'user_label', 'fields', 'created_at']);

        return response()->json([
            'data'      => $page->getCollection()->map(fn (ErrorLog $e) => $this->row($e))->values(),
            'meta'      => ['total' => $page->total(), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage()],
            'stats'     => $this->logs->stats($filtered),
            'downloads' => $this->logs->recentDownloads(),
        ]);
    }

    public function show(ErrorLog $errorLog)
    {
        return response()->json(['data' => $this->row($errorLog) + ['trace' => (string) $errorLog->trace]]);
    }

    public function download(Request $request)
    {
        $rows = $request->filled('id')
            ? ErrorLog::whereKey((int) $request->query('id'))->get()
            : $this->logs->forDownload($this->filtered($request));

        if ($rows->count() === 1) {
            $name = "log-error-{$rows->first()->ref}.txt";
        } else {
            $days = $this->days($request);
            $from = $this->logs->since($days)->timezone(ErrorLogService::TZ)->format('Y-m-d');
            $name = "log-error-{$from}_sd_" . now(ErrorLogService::TZ)->format('Y-m-d') . '.txt';
        }

        $this->logs->recordDownload($request->user()?->id, $name);
        $body = $rows->isEmpty() ? "Tidak ada error yang cocok dengan filter.\n" : $this->logs->toTxt($rows);

        return response()->streamDownload(fn () => print($body), $name, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }

    public function raw(Request $request)
    {
        $data = $request->validate(
            ['date' => ['required', 'date_format:Y-m-d']],
            ['date.required' => 'Pilih tanggal log.', 'date.date_format' => 'Tanggal tidak valid.'],
        );
        $name = "laravel-{$data['date']}.log";
        $this->logs->recordDownload($request->user()?->id, $name);

        return response()->streamDownload(
            fn () => $this->logs->streamRaw($data['date'], function (string $line) { echo $line; }),
            $name,
            ['Content-Type' => 'text/plain; charset=UTF-8'],
        );
    }

    private function filtered(Request $request)
    {
        return $this->logs->query($this->days($request), trim((string) $request->query('q', '')), (string) $request->query('kind', ''));
    }

    private function days(Request $request): int
    {
        $days = (int) $request->query('days', 7);

        return in_array($days, [1, 7, 30], true) ? $days : 7;
    }

    private function row(ErrorLog $e): array
    {
        return [
            'id'         => $e->id,
            'ref'        => $e->ref,
            'kind'       => $e->kind,
            'class'      => $e->class,
            'message'    => $e->message,
            'location'   => $e->location,
            'page'       => $e->page,
            'user'       => $e->user_label,
            'fields'     => $e->fields ?? [],
            'created_at' => $e->created_at?->toISOString(),
        ];
    }
}
