<?php

namespace App\Services;

use App\Models\Project;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Assignment\AvailabilityChecker;
use App\Services\Assignment\PicPicker;
use App\Services\Sla\SlaReportService;
use App\Services\Sla\SlaTurnService;
use App\Support\EmailFormat;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * Ringkasan harian tiket untuk CEO (revisi pasca-E2E B8b). Hanya membaca.
 * "Hari ini" dihitung dalam WIB; tiap tiket muncul sekali di "Perlu perhatian"
 * (urutan kategori: lewat target, menunggu distribusi PM, PIC tidak tersedia).
 */
class CeoDigestService
{
    public const PM_WAIT_MINUTES = 120;
    public const MAX_ROWS = 10;

    public function __construct(
        private SlaReportService $report,
        private SlaTurnService $turns,
        private AvailabilityChecker $availability,
    ) {}

    /** Hari kerja menurut pengaturan SLA (berlaku juga di mode 24 jam). */
    public function isWorkDay(CarbonInterface $at): bool
    {
        $set = SlaSetting::current();
        $day = Carbon::instance($at)->setTimezone(SlaSetting::TIMEZONE);

        return in_array($day->dayOfWeek, $set->workDays(), true)
            && !in_array($day->toDateString(), $set->holidayDates(), true);
    }

    /**
     * @return array{counts: array{new:int, closed:int, open:int, late:int},
     *               attention: list<array{ticket_id:int, ticket_number:string, subject:string, line:string, tag:string, tone:string}>}
     */
    public function build(CarbonInterface $now): array
    {
        $local = Carbon::instance($now)->setTimezone(SlaSetting::TIMEZONE);
        $from = $local->copy()->startOfDay()->utc();
        $to = $local->copy()->endOfDay()->utc();

        $overdue = $this->report->overdue();

        $counts = [
            'new'    => Ticket::whereBetween('created_at', [$from, $to])->count(),
            'closed' => Ticket::whereBetween('closed_at', [$from, $to])->count(),
            'open'   => $this->openQuery()->count(),
            'late'   => count($overdue),
        ];

        $rows = [];
        foreach ($overdue as $o) {
            $rows[] = $this->row($o['ticket_id'], $o['ticket_number'], $o['subject'],
                ($o['organization'] ? "{$o['organization']} · " : '') . 'menunggu ' . ($o['side'] === 'customer' ? 'customer' : 'Viriya') . ' '
                    . EmailFormat::duration(Carbon::parse($o['since']), $now),
                'Lewat target', 'late');
        }
        $rows = array_merge($rows, $this->queueRows($now), $this->awayRows($now));

        $seen = [];
        $attention = [];
        foreach ($rows as $r) {
            if (isset($seen[$r['ticket_id']])) {
                continue;
            }
            $seen[$r['ticket_id']] = true;
            $attention[] = $r;
            if (count($attention) === self::MAX_ROWS) {
                break;
            }
        }

        return ['counts' => $counts, 'attention' => $attention];
    }

    private function openQuery()
    {
        return Ticket::query()->whereNotIn('status', PicPicker::CLOSED_STATUSES)->whereNull('closed_at');
    }

    /** Antrean Distribusi Tiket (proyek ber-PM) yang menunggu ≥ 2 jam kerja. */
    private function queueRows(CarbonInterface $now): array
    {
        $set = SlaSetting::current();
        $projects = Project::whereNotNull('pm_user_id')->pluck('name', 'id');
        $tickets = $projects->isEmpty() ? collect() : $this->openQuery()
            ->whereIn('project_id', $projects->keys())
            ->whereNull('team_group_id')
            ->whereNull('assigned_to')
            ->orderBy('created_at')
            ->get(['id', 'ticket_number', 'subject', 'project_id', 'created_at']);

        $rows = [];
        foreach ($tickets as $t) {
            $since = TicketEvent::where('ticket_id', $t->id)->where('type', TicketEvent::PM_QUEUED)->max('created_at');
            $since = $since ? Carbon::parse($since) : $t->created_at;
            $minutes = $this->turns->minutes($since, $now, $set);
            if ($minutes < self::PM_WAIT_MINUTES) {
                continue;
            }
            $rows[] = $this->row($t->id, $t->ticket_number, $t->subject,
                (($projects[$t->project_id] ?? null) ? "{$projects[$t->project_id]} · " : '') . 'menunggu distribusi PM '
                    . EmailFormat::duration($now->copy()->subMinutes($minutes), $now),
                'Belum ada PIC', 'queue');
        }

        return $rows;
    }

    /** Tiket terbuka yang PIC-nya sedang tidak tersedia (cuti, sakit, …). */
    private function awayRows(CarbonInterface $now): array
    {
        $tickets = $this->openQuery()
            ->whereNotNull('assigned_to')
            ->with('organization:id,name')
            ->orderBy('created_at')
            ->get(['id', 'ticket_number', 'subject', 'organization_id', 'assigned_to']);
        $away = $this->availability->unavailable($tickets->pluck('assigned_to')->map(fn ($id) => (int) $id)->unique()->values()->all(), $now);
        $names = User::whereIn('id', array_keys($away))->pluck('name', 'id');

        $rows = [];
        foreach ($tickets as $t) {
            $label = $away[(int) $t->assigned_to] ?? null;
            if ($label === null) {
                continue;
            }
            $rows[] = $this->row($t->id, $t->ticket_number, $t->subject,
                ($t->organization?->name ? "{$t->organization->name} · " : '') . 'PIC ' . ($names[$t->assigned_to] ?? '-'),
                $label, 'away');
        }

        return $rows;
    }

    private function row(int $id, ?string $number, ?string $subject, string $line, string $tag, string $tone): array
    {
        return [
            'ticket_id'     => $id,
            'ticket_number' => (string) $number,
            'subject'       => (string) $subject,
            'line'          => $line,
            'tag'           => $tag,
            'tone'          => $tone,
        ];
    }
}
