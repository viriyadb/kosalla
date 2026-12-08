<?php

namespace App\Services;

use App\Models\ErrorLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Admin → Log Error: menyimpan error server + database (selain ke laravel.log),
 * mencari, menyusun unduhan .txt, dan memotong log mentah per tanggal.
 */
class ErrorLogService
{
    public const TZ = 'Asia/Jakarta';
    private const MAX_DOWNLOAD = 1000;

    /**
     * Simpan satu error. Tidak pernah melempar: kalau database sedang bermasalah,
     * error tetap ada di laravel.log.
     *
     * @param  array{ref:string, lokasi:string, halaman:string, user:string, isian:array}  $context
     */
    public function record(Throwable $e, array $context, ?int $userId): void
    {
        try {
            // Dalam transaksi terbuka ini jadi savepoint: kalau simpan gagal,
            // hanya savepoint yang dibatalkan, bukan transaksi pemanggil.
            DB::transaction(fn () => ErrorLog::create([
                'ref'        => $context['ref'],
                'kind'       => $e instanceof QueryException ? 'database' : 'server',
                'class'      => Str::limit(class_basename($e), 150, ''),
                'message'    => Str::limit($e->getMessage(), 2000),
                'location'   => Str::limit($context['lokasi'], 255, ''),
                'page'       => Str::limit($context['halaman'], 255, ''),
                'user_id'    => $userId,
                'user_label' => Str::limit($context['user'], 255, ''),
                'fields'     => array_values($context['isian']),
                'trace'      => Str::limit($this->trace($e), 20000),
                'created_at' => now(),
            ]));
        } catch (Throwable) {
            // Sengaja diam: pencatatan error tidak boleh memicu error baru.
        }
    }

    /** Jejak dengan path relatif ke folder proyek (app/..., vendor/...). */
    public function trace(Throwable $e): string
    {
        $base = base_path() . DIRECTORY_SEPARATOR;

        return str_replace([$base, str_replace('\\', '/', $base)], '', $e->getTraceAsString());
    }

    /** @return Builder<ErrorLog> */
    public function query(int $days, string $q = '', string $kind = ''): Builder
    {
        return ErrorLog::query()
            ->where('created_at', '>=', $this->since($days))
            ->when(in_array($kind, ErrorLog::KINDS, true), fn ($b) => $b->where('kind', $kind))
            ->when($q !== '', function ($b) use ($q) {
                $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($q)) . '%';
                $b->where(fn ($w) => $w
                    ->whereRaw('LOWER(ref) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(class) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(location) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(page) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(user_label) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(message) LIKE ?', [$like]));
            })
            ->orderByDesc('created_at')
            ->orderByDesc('id');
    }

    /** 1 = hari ini (WIB), selain itu N hari terakhir. */
    public function since(int $days): Carbon
    {
        return $days <= 1
            ? now(self::TZ)->startOfDay()->utc()
            : now()->subDays($days);
    }

    public function stats(Builder $filtered): array
    {
        $top = (clone $filtered)->reorder()
            ->select('location')
            ->get()
            ->countBy(fn ($r) => basename(explode(':', $r->location)[0]))
            ->sortDesc();

        return [
            'today'          => ErrorLog::where('created_at', '>=', $this->since(1))->count(),
            'week'           => ErrorLog::where('created_at', '>=', $this->since(7))->count(),
            'top_file'       => $top->isEmpty() ? null : ['file' => $top->keys()->first(), 'count' => $top->first()],
            'retention_days' => ErrorLog::RETENTION_DAYS,
        ];
    }

    /** @return Collection<int, ErrorLog> */
    public function forDownload(Builder $filtered): Collection
    {
        return $filtered->limit(self::MAX_DOWNLOAD)->get();
    }

    public function toTxt(Collection $rows): string
    {
        return $rows->map(function (ErrorLog $e) {
            $at = $e->created_at->copy()->timezone(self::TZ)->format('Y-m-d H:i:s');
            $trace = collect(preg_split('/\R/', (string) $e->trace))->map(fn ($l) => "    {$l}")->implode("\n");

            return implode("\n", [
                "[{$at} WIB] [{$e->ref}] {$e->class} di {$e->location}",
                "  halaman : {$e->page}",
                '  user    : ' . ($e->user_label ?: '-'),
                '  isian   : ' . (implode(', ', $e->fields ?? []) ?: '-'),
                "  pesan   : {$e->message}",
                '  jejak   :',
                $trace,
            ]) . "\n";
        })->implode("\n");
    }

    /**
     * Log mentah satu tanggal: file harian (LOG_STACK=daily) bila ada, selain itu
     * potongan laravel.log yang entrinya bertanggal itu. Ditulis baris per baris.
     */
    public function streamRaw(string $date, callable $write): void
    {
        $single = config('logging.channels.single.path', storage_path('logs/laravel.log'));
        $daily = dirname($single) . "/laravel-{$date}.log";

        if (is_file($daily)) {
            $this->eachLine($daily, $write);

            return;
        }
        if (!is_file($single)) {
            return;
        }

        $inside = false;
        $this->eachLine($single, function (string $line) use ($date, &$inside, $write) {
            if (preg_match('/^\[(\d{4}-\d{2}-\d{2}) /', $line, $m)) {
                $inside = $m[1] === $date;
            }
            if ($inside) {
                $write($line);
            }
        });
    }

    public function recordDownload(?int $userId, string $file): void
    {
        DB::table('error_log_downloads')->insert(['user_id' => $userId, 'file' => $file, 'created_at' => now()]);
    }

    public function recentDownloads(int $limit = 5): array
    {
        return DB::table('error_log_downloads as d')
            ->leftJoin('users as u', 'u.id', '=', 'd.user_id')
            ->orderByDesc('d.created_at')->orderByDesc('d.id')
            ->limit($limit)
            ->get(['u.name', 'd.file', 'd.created_at'])
            ->map(fn ($r) => ['user' => $r->name ?? '-', 'file' => $r->file, 'at' => Carbon::parse($r->created_at)->toISOString()])
            ->all();
    }

    public function prune(): int
    {
        return ErrorLog::where('created_at', '<', now()->subDays(ErrorLog::RETENTION_DAYS))->delete();
    }

    private function eachLine(string $path, callable $fn): void
    {
        $h = fopen($path, 'rb');
        if (!$h) {
            return;
        }
        try {
            while (($line = fgets($h)) !== false) {
                $fn(rtrim($line, "\r\n") . "\n");
            }
        } finally {
            fclose($h);
        }
    }
}
