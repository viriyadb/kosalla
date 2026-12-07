<?php

namespace App\Services;

use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;

/**
 * Penyusun data PDF tiket (report daftar tiket + satu tiket).
 * Sengaja TANPA SLA (keputusan user fitur 6).
 */
class TicketPdfService
{
    /** Batas jumlah tiket per PDF report. */
    public const REPORT_LIMIT = 500;

    public const TZ = 'Asia/Jakarta';

    private const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    /* ------------------------------------------------------------------
     |  Format murni
     * ------------------------------------------------------------------ */

    private static function wib(CarbonInterface $t): Carbon
    {
        return Carbon::instance($t)->copy()->setTimezone(self::TZ);
    }

    /** 21/11/2026 09.14 */
    public static function wibDateTime(?CarbonInterface $t): string
    {
        return $t ? self::wib($t)->format('d/m/Y H.i') : '—';
    }

    /** 21/11/26 09.14 */
    public static function wibShort(?CarbonInterface $t): string
    {
        return $t ? self::wib($t)->format('d/m/y H.i') : '—';
    }

    /** 21 Nov 2026 */
    public static function wibDate(CarbonInterface $t): string
    {
        $w = self::wib($t);

        return $w->day . ' ' . self::MONTHS[$w->month - 1] . ' ' . $w->year;
    }

    /** 7 Des 2026 10.40 WIB */
    public static function printedAt(CarbonInterface $t): string
    {
        return self::wibDate($t) . ' ' . self::wib($t)->format('H.i') . ' WIB';
    }

    /** 2 hari 3 jam / 3 jam 10 mnt / 45 mnt */
    public static function duration(?int $seconds): string
    {
        if ($seconds === null || $seconds < 0) {
            return '—';
        }

        $minutes = intdiv($seconds, 60);
        $days = intdiv($minutes, 1440);
        $hours = intdiv($minutes % 1440, 60);
        $mins = $minutes % 60;

        if ($days > 0) {
            return "{$days} hari {$hours} jam";
        }
        if ($hours > 0) {
            return "{$hours} jam {$mins} mnt";
        }

        return "{$mins} mnt";
    }

    /** 512 B / 310 KB / 2,4 MB / 1,0 GB */
    public static function fileSize(int $bytes): string
    {
        if ($bytes < 1024) {
            return max(0, $bytes) . ' B';
        }
        if ($bytes < 1024 * 1024) {
            return (int) round($bytes / 1024) . ' KB';
        }
        if ($bytes < 1024 * 1024 * 1024) {
            return number_format($bytes / (1024 * 1024), 1, ',', '.') . ' MB';
        }

        return number_format($bytes / (1024 * 1024 * 1024), 1, ',', '.') . ' GB';
    }

    public static function isClosedStatus(?string $status): bool
    {
        return in_array(strtolower(trim((string) $status)), ['closed', 'close'], true);
    }

    public static function statusLabel(?string $status): string
    {
        $s = strtolower(trim((string) $status));

        return match (true) {
            $s === '' => 'Semua',
            self::isClosedStatus($s) => 'Closed',
            $s === 'open' => 'Open',
            $s === 'in_progress' => 'In Progress',
            $s === 'resolved' => 'Resolved',
            default => ucwords(str_replace(['_', '-'], ' ', $s)),
        };
    }

    public static function priorityLabel(?string $priority): string
    {
        $p = trim((string) $priority);

        return $p === '' ? '—' : ucfirst(strtolower($p));
    }

    /** Tanggal filter (Y-m-d, sudah tanggal WIB) → "1 Nov 2026". */
    private static function filterDate(string $ymd): string
    {
        $d = Carbon::createFromFormat('Y-m-d', $ymd, self::TZ);

        return $d->day . ' ' . self::MONTHS[$d->month - 1] . ' ' . $d->year;
    }

    public static function rangeLabel(?string $from, ?string $to): string
    {
        if (!$from && !$to) {
            return 'Semua tanggal';
        }
        if ($from && $to) {
            return self::filterDate($from) . ' – ' . self::filterDate($to);
        }

        return $from ? 'Sejak ' . self::filterDate($from) : 'Sampai ' . self::filterDate($to);
    }

    public static function reportFilename(string $organizationName, int $organizationId, ?string $from, ?string $to): string
    {
        $slug = Str::slug($organizationName) ?: "org-{$organizationId}";
        $ymd = fn (string $d) => str_replace('-', '', $d);
        $range = (!$from && !$to)
            ? 'semua'
            : ($from ? $ymd($from) : 'awal') . '-' . ($to ? $ymd($to) : 'kini');

        return "report-tiket-{$slug}-{$range}.pdf";
    }

    public static function ticketFilename(string $ticketNumber, bool $internal): string
    {
        $safe = preg_replace('/[^A-Za-z0-9._-]+/', '-', $ticketNumber);
        $safe = trim((string) $safe, '-') ?: 'tiket';

        return $safe . ($internal ? '-internal' : '') . '.pdf';
    }

    public static function limitMessage(int $count, bool $isSuperadmin): string
    {
        $n = number_format($count, 0, ',', '.');
        $limit = self::REPORT_LIMIT;

        return "Ada {$n} tiket, lewat batas PDF {$limit} tiket per file. Persempit rentang tanggal"
            . ($isSuperadmin ? ', atau unduh Excel.' : '.');
    }
}
