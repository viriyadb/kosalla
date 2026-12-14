<?php

namespace App\Services\Assignment;

use App\Models\Project;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Bell\BellService;
use App\Services\Sla\SlaTurnService;
use App\Support\EmailFormat;
use Carbon\CarbonInterface;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Revisi pasca-E2E B6: antrean Distribusi Tiket milik PM.
 * - awaiting(): ringkasan untuk kartu "Menunggu distribusi" di Tiket Saya;
 * - run(): lonceng sekali ke PM untuk tiket yang menunggu ≥ 2 jam kerja
 *   sejak masuk antrean (event pm_queued terakhir).
 */
class PmReminderService
{
    public const KIND = 'pm_reminder';
    public const WAIT_MINUTES = 120;

    public function __construct(private SlaTurnService $turns, private BellService $bell) {}

    /** Tiket antrean proyek ber-PM (opsional: milik satu PM), urut tertua. */
    private function queue(?int $pmUserId = null): Collection
    {
        $projects = Project::query()
            ->whereNotNull('pm_user_id')
            ->when($pmUserId, fn ($q) => $q->where('pm_user_id', $pmUserId))
            ->get(['id', 'name', 'pm_user_id'])
            ->keyBy('id');
        if ($projects->isEmpty()) {
            return collect();
        }

        return Ticket::query()
            ->whereIn('project_id', $projects->keys())
            ->whereNull('team_group_id')
            ->whereNull('assigned_to')
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->orderBy('created_at')
            ->get(['id', 'ticket_number', 'subject', 'priority', 'project_id', 'created_at'])
            ->each(fn (Ticket $t) => $t->setRelation('pmProject', $projects[$t->project_id]));
    }

    /** Waktu tiket masuk antrean: event pm_queued terakhir, selain itu waktu dibuat. */
    private function queuedAt(Ticket $t): Carbon
    {
        $at = TicketEvent::where('ticket_id', $t->id)->where('type', TicketEvent::PM_QUEUED)->max('created_at');

        return $at ? Carbon::parse($at) : Carbon::instance($t->created_at);
    }

    /**
     * Ringkasan antrean untuk Tiket Saya; null bila user bukan PM proyek mana pun.
     *
     * @return array{count:int, oldest: array<string,mixed>|null}|null
     */
    public function awaiting(User $user): ?array
    {
        if (!Project::where('pm_user_id', $user->id)->exists()) {
            return null;
        }
        $queue = $this->queue((int) $user->id);
        $oldest = $queue->first();

        return [
            'count'  => $queue->count(),
            'oldest' => $oldest ? [
                'id'            => $oldest->id,
                'ticket_number' => $oldest->ticket_number,
                'subject'       => $oldest->subject,
                'priority'      => $oldest->priority,
                'waiting_since' => $this->queuedAt($oldest)->toISOString(),
            ] : null,
        ];
    }

    /** @return int jumlah tiket yang diingatkan */
    public function run(CarbonInterface $now): int
    {
        $set = SlaSetting::current();
        $sent = 0;

        foreach ($this->queue() as $t) {
            $since = $this->queuedAt($t);
            if ($this->turns->minutes($since, $now, $set) < self::WAIT_MINUTES) {
                continue;
            }
            $pmId = (int) $t->pmProject->pm_user_id;
            if ($this->alreadyReminded($t->id, $pmId, $since)) {
                continue;
            }

            $ref = $t->ticket_number ?: "#{$t->id}";
            $priority = EmailFormat::priorityLabel($t->priority);
            $this->bell->push([User::find($pmId)], self::KIND, $t, 'Tiket proyek menunggu distribusi 2 jam',
                "{$ref} · {$t->pmProject->name}" . ($priority ? " · prioritas {$priority}" : ''));
            $sent++;
        }

        return $sent;
    }

    private function alreadyReminded(int $ticketId, int $pmId, CarbonInterface $since): bool
    {
        return DatabaseNotification::query()
            ->where('type', BellService::TYPE)
            ->where('notifiable_id', $pmId)
            ->where('data->kind', self::KIND)
            ->where('data->ticket_id', $ticketId)
            ->where('created_at', '>=', $since)
            ->exists();
    }
}
