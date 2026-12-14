<?php

namespace App\Services\Sla;

use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use App\Services\Bell\BellService;
use App\Services\NotificationRecipientService;
use Carbon\CarbonInterface;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Carbon;

/**
 * Revisi pasca-E2E B3: tiket yang giliran berjalannya "Masih kami kerjakan"
 * (work) sudah ≥ batas hari kerja → lonceng sekali per giliran ke PIC + Team
 * Lead divisi. Hanya pengingat: status SLA tidak berubah (work tidak dinilai).
 */
class HoldReminderService
{
    public const KIND = 'hold_reminder';

    public function __construct(
        private SlaReportService $report,
        private SlaTurnService $turns,
        private BellService $bell,
        private NotificationRecipientService $recipients,
    ) {}

    /** @return int jumlah tiket yang diingatkan */
    public function run(CarbonInterface $now): int
    {
        $set = SlaSetting::current();
        $threshold = $set->holdReminderMinutes();

        $tickets = Ticket::query()
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->whereNull('closed_at')
            ->whereNotNull('assigned_to')
            // Hanya tiket yang pernah dibalas "masih kami kerjakan".
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('ticket_comments')
                ->whereColumn('ticket_comments.ticket_id', 'tickets.id')
                ->where('ticket_comments.sla_hold', true))
            ->get(['id', 'ticket_number', 'subject', 'organization_id', 'team_group_id', 'assigned_to', 'created_at']);

        $msgs = $this->report->messages($tickets->pluck('id')->all());
        $sent = 0;

        foreach ($tickets as $t) {
            $turns = $this->turns->turns($t->created_at, null, $msgs[$t->id] ?? [], $set, $now);
            $last = end($turns);
            if (!$last || !$last['running'] || $last['side'] !== 'work' || $last['minutes'] < $threshold) {
                continue;
            }

            $start = Carbon::parse($last['start']);
            if ($this->alreadyReminded($t->id, $start)) {
                continue;
            }

            $days = max(1, (int) $set->hold_reminder_days);
            $title = $days === 1
                ? 'Belum ada kabar ke customer sejak kemarin'
                : "Belum ada kabar ke customer sejak {$days} hari kerja";
            $ref = $t->ticket_number ?: "#{$t->id}";
            $to = collect([User::find($t->assigned_to)]);
            if ($t->team_group_id) {
                $to = $to->merge($this->recipients->divisionLeads((int) $t->team_group_id, (int) $t->organization_id));
            }

            $this->bell->push($to, self::KIND, $t, $title, "{$ref} · balasan terakhir \"Masih kami kerjakan\". Kirim pembaruan ke customer.");
            $sent++;
        }

        return $sent;
    }

    private function alreadyReminded(int $ticketId, CarbonInterface $since): bool
    {
        return DatabaseNotification::query()
            ->where('type', BellService::TYPE)
            ->where('data->kind', self::KIND)
            ->where('data->ticket_id', $ticketId)
            ->where('created_at', '>=', $since)
            ->exists();
    }
}
