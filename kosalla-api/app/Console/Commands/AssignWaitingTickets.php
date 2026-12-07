<?php

namespace App\Console\Commands;

use App\Models\Ticket;
use App\Notifications\TicketAssignedNotification;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\NotificationRecipientService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

/**
 * Sweep tiket yang menunggu PIC (fitur 9 fase 2). Dijadwalkan tiap 10 menit
 * di routes/console.php (butuh cron `schedule:run` di server).
 *
 * Hanya tiket dengan assignment_waiting_since terisi (dibuat/dilempar setelah
 * fitur ini aktif) — tiket lama tanpa PIC tidak pernah tersentuh.
 */
class AssignWaitingTickets extends Command
{
    protected $signature = 'tickets:assign-waiting';

    protected $description = 'Coba pilih PIC untuk tiket yang sedang menunggu PIC';

    public function handle(TicketAssignmentService $assignment, NotificationRecipientService $recipients): int
    {
        $assigned = 0;
        $waiting = 0;

        Ticket::query()
            ->whereNotNull('assignment_waiting_since')
            ->whereNull('assigned_to')
            ->whereNotNull('team_group_id')
            ->whereNotIn('status', PicPicker::CLOSED_STATUSES)
            ->orderBy('assignment_waiting_since')
            ->orderBy('id')
            ->chunkById(100, function ($tickets) use ($assignment, $recipients, &$assigned, &$waiting) {
                foreach ($tickets as $ticket) {
                    $result = $assignment->autoAssign($ticket, TicketAssignmentService::SOURCE_SWEEP, false);

                    if (!$result->user) {
                        $waiting++;
                        continue;
                    }

                    $assigned++;
                    if (!empty($result->user->email)) {
                        $recipients->logDispatch(TicketAssignedNotification::class, $ticket, collect([$result->user]), 'ticket.pic.sweep');
                        Notification::send($result->user, new TicketAssignedNotification($ticket, 'new', null, $result->note));
                    }
                }
            });

        Log::info('[tickets:assign-waiting] selesai', ['assigned' => $assigned, 'still_waiting' => $waiting]);
        $this->info("PIC terpilih: {$assigned}, masih menunggu: {$waiting}");

        return self::SUCCESS;
    }
}
