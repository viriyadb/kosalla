<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use App\Support\HtmlSanitizer;
use Barryvdh\DomPDF\Facade\Pdf;
use Barryvdh\DomPDF\PDF as DomPdfWrapper;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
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

    /* ------------------------------------------------------------------
     |  Bantuan isi
     * ------------------------------------------------------------------ */

    private static function isInternalRole(?User $user): bool
    {
        return $user !== null && in_array((int) $user->master_role_id, [1, 2], true);
    }

    /** "Admin Viriya (Viriya)" — pencetak selalu superadmin/staf. */
    private static function printerLabel(User $printer): string
    {
        return trim((string) $printer->name) . ' (Viriya)';
    }

    private static function personName(?User $user, $fallbackId = null): string
    {
        if ($user && trim((string) $user->name) !== '') {
            return (string) $user->name;
        }

        return $fallbackId ? "Pengguna #{$fallbackId}" : '—';
    }

    /**
     * HTML isi pesan/deskripsi untuk PDF: dibersihkan (whitelist), gambar
     * diganti teks "[gambar]" (PDF tidak menyematkan gambar). Teks polos
     * (tanpa tag) di-escape dan baris barunya dipertahankan.
     */
    public static function bodyHtml(?string $body): string
    {
        $body = (string) $body;
        if (trim($body) === '') {
            return '';
        }

        if (!preg_match('/<[a-z!\/][^>]*>/i', $body)) {
            return nl2br(e(trim($body)), false);
        }

        $clean = HtmlSanitizer::clean($body);

        return trim((string) preg_replace('/<img\b[^>]*>/i', '[gambar]', $clean));
    }

    private static function seconds(?CarbonInterface $from, ?CarbonInterface $to): ?int
    {
        if (!$from || !$to) {
            return null;
        }

        return $to->getTimestamp() - $from->getTimestamp();
    }

    private static function attachmentRow(TicketAttachment $a): array
    {
        return [
            'name' => (string) $a->original_name,
            'size' => self::fileSize((int) $a->size),
        ];
    }

    /* ------------------------------------------------------------------
     |  Render
     * ------------------------------------------------------------------ */

    /**
     * Render view ke PDF (A4 portrait) + nomor halaman "Halaman X dari Y"
     * di kanan bawah setiap halaman. counter(pages) CSS tidak didukung
     * DomPDF 3, jadi nomor digambar lewat canvas setelah render.
     */
    public function renderPdf(string $view, array $data): DomPdfWrapper
    {
        $pdf = Pdf::loadView($view, $data)
            ->setPaper('a4', 'portrait')
            ->setOption('isRemoteEnabled', false) // tidak fetch resource eksternal
            ->setOption('isPhpEnabled', false)    // tidak eksekusi PHP di template
            ->setOption('isHtml5ParserEnabled', true)
            ->setOption('defaultFont', 'DejaVu Sans');

        $pdf->render();

        $dompdf = $pdf->getDomPDF();
        $font = $dompdf->getFontMetrics()->getFont('DejaVu Sans');
        $dompdf->getCanvas()->page_script(
            function (int $page, int $count, $canvas, $metrics) use ($font) {
                $text = "Halaman {$page} dari {$count}";
                $size = 6.4;
                $width = $metrics->getTextWidth($text, $font, $size);
                // Margin kanan 36px = 27pt; sejajar teks kaki (footer HTML).
                $canvas->text($canvas->get_width() - 27 - $width, $canvas->get_height() - 31.5, $text, $font, $size, [0.392, 0.455, 0.545]);
            }
        );

        return $pdf;
    }

    /* ------------------------------------------------------------------
     |  PDF report
     * ------------------------------------------------------------------ */

    /**
     * Tiket satu organisasi, terfilter. $from/$to = tanggal WIB (Y-m-d),
     * inklusif. Status 'closed' juga menangkap status lama 'close'.
     */
    public function reportQuery(int $organizationId, ?string $from, ?string $to, ?string $status): Builder
    {
        return Ticket::query()
            ->where('organization_id', $organizationId)
            ->when($from, fn ($q) => $q->where(
                'created_at',
                '>=',
                Carbon::createFromFormat('Y-m-d', $from, self::TZ)->startOfDay()->utc()
            ))
            ->when($to, fn ($q) => $q->where(
                'created_at',
                '<',
                Carbon::createFromFormat('Y-m-d', $to, self::TZ)->startOfDay()->addDay()->utc()
            ))
            ->when($status, function ($q) use ($status) {
                $status === 'closed'
                    ? $q->whereIn('status', ['closed', 'close'])
                    : $q->where('status', $status);
            });
    }

    /** Data view `pdf.ticket-report`. Tanpa isi pesan, tanpa SLA. */
    public function reportViewData(
        Organization $organization,
        Builder $query,
        ?string $from,
        ?string $to,
        ?string $status,
        User $printer,
        CarbonInterface $now
    ): array {
        $tickets = (clone $query)
            ->with(['creator:id,name'])
            ->orderBy('created_at')
            ->orderBy('id')
            ->limit(self::REPORT_LIMIT)
            ->get();

        $closedTickets = $tickets->filter(fn (Ticket $t) => self::isClosedStatus($t->status));
        $durations = $closedTickets
            ->map(fn (Ticket $t) => self::seconds($t->created_at, $t->closed_at))
            ->filter(fn ($s) => $s !== null && $s >= 0);
        $avg = $durations->isEmpty() ? null : (int) round($durations->avg());

        $rows = $tickets->map(function (Ticket $t) {
            $closed = self::isClosedStatus($t->status);

            return [
                'number' => (string) $t->ticket_number,
                'subject' => (string) $t->subject,
                'status' => self::statusLabel($t->status),
                'priority' => self::priorityLabel($t->priority),
                'created' => self::wibShort($t->created_at),
                'closed' => $closed ? self::wibShort($t->closed_at) : '—',
                'duration' => $closed ? self::duration(self::seconds($t->created_at, $t->closed_at)) : '—',
                'creator' => self::personName($t->creator, $t->created_by),
            ];
        })->values()->all();

        $total = $tickets->count();
        $closedCount = $closedTickets->count();

        return [
            'internal' => false,
            'docTitle' => 'Report Tiket',
            'docSubtitle' => (string) $organization->name,
            'printedBy' => self::printerLabel($printer),
            'printedAt' => self::printedAt($now),
            'meta' => [
                ['Organisasi', (string) $organization->name],
                ['Rentang', self::rangeLabel($from, $to)],
                ['Status', self::statusLabel($status)],
                ['Dicetak oleh', self::printerLabel($printer)],
            ],
            'summary' => [
                ['Total tiket', (string) $total],
                ['Open', (string) ($total - $closedCount)],
                ['Closed', (string) $closedCount],
                ['Rata-rata selesai', self::duration($avg)],
            ],
            'rows' => $rows,
        ];
    }

    /* ------------------------------------------------------------------
     |  PDF satu tiket
     * ------------------------------------------------------------------ */

    /**
     * Data view `pdf.ticket-detail`.
     * $internal = false → komentar is_internal (beserta lampirannya) TIDAK diambil.
     */
    public function ticketViewData(Ticket $ticket, bool $internal, User $printer, CarbonInterface $now): array
    {
        $ticket->loadMissing([
            'organization:id,name',
            'location:id,name,branch_id',
            'location.branch:id,name',
            'creator:id,name,master_role_id',
            'closedBy:id,name',
            'assignee:id,name',
            'teamGroup:id,name',
            'inventoryItem:id,name',
        ]);

        $comments = TicketComment::query()
            ->where('ticket_id', $ticket->id)
            ->when(!$internal, fn ($q) => $q->where('is_internal', false))
            ->with([
                'user:id,name,master_role_id',
                'attachments' => fn ($q) => $q->orderBy('created_at')->orderBy('id'),
            ])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $ticketAttachments = TicketAttachment::query()
            ->where('ticket_id', $ticket->id)
            ->whereNull('ticket_comment_id')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $closed = self::isClosedStatus($ticket->status);

        $location = $ticket->location
            ? implode(' · ', array_filter([$ticket->location->branch?->name, $ticket->location->name]))
            : '';

        $closedValue = 'Belum ditutup';
        if ($closed) {
            $closedValue = self::wibDateTime($ticket->closed_at)
                . ($ticket->closedBy ? ' · ' . $ticket->closedBy->name : '');
        }

        $division = trim((string) $ticket->teamGroup?->name);
        $pic = trim((string) $ticket->assignee?->name);

        $rows = [
            ['Subjek', (string) $ticket->subject],
            ['Status', self::statusLabel($ticket->status)],
            ['Organisasi', (string) ($ticket->organization?->name ?? '—')],
            ['Lokasi', $location !== '' ? $location : '—'],
            ['Produk', (string) ($ticket->inventoryItem?->name ?? '—')],
            ['Kategori', trim((string) $ticket->category) !== '' ? (string) $ticket->category : '—'],
            ['Prioritas', self::priorityLabel($ticket->priority)],
            ['Dibuat', self::wibDateTime($ticket->created_at) . ' · ' . self::personName($ticket->creator, $ticket->created_by)],
            ['Ditutup', $closedValue],
            $closed
                ? ['Lama penanganan', self::duration(self::seconds($ticket->created_at, $ticket->closed_at))]
                : ['Terbuka', self::duration(self::seconds($ticket->created_at, $now))],
            ['Divisi · PIC', ($division !== '' ? $division : '—') . ' · ' . ($pic !== '' ? $pic : '—')],
        ];

        $messages = $comments->map(fn (TicketComment $c) => [
            'author' => self::personName($c->user, $c->user_id)
                . ($c->user ? (self::isInternalRole($c->user) ? ' (Viriya)' : ' (Customer)') : ''),
            'at' => self::wibDateTime($c->created_at),
            'isInternal' => (bool) $c->is_internal,
            'bodyHtml' => self::bodyHtml($c->body),
            'attachments' => $c->attachments->map(fn ($a) => self::attachmentRow($a))->values()->all(),
        ])->values()->all();

        return [
            'internal' => $internal,
            'docTitle' => 'Detail Tiket',
            'docSubtitle' => (string) $ticket->ticket_number,
            'printedBy' => self::printerLabel($printer),
            'printedAt' => self::printedAt($now),
            'rows' => $rows,
            'descriptionHtml' => self::bodyHtml($ticket->description_html),
            'ticketAttachments' => $ticketAttachments->map(fn ($a) => self::attachmentRow($a))->values()->all(),
            'messages' => $messages,
        ];
    }

    public static function limitMessage(int $count, bool $isSuperadmin): string
    {
        $n = number_format($count, 0, ',', '.');
        $limit = self::REPORT_LIMIT;

        return "Ada {$n} tiket, lewat batas PDF {$limit} tiket per file. Persempit rentang tanggal"
            . ($isSuperadmin ? ', atau unduh Excel.' : '.');
    }
}
