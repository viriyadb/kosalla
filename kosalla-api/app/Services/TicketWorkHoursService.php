<?php

namespace App\Services;

use App\Models\Scopes\ExcludeInternalTickets;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Support\Facades\DB;

/**
 * Jam pengerjaan tiket. Yang boleh mengisi sama dengan yang boleh menutup
 * tiket, dan hanya selama tiket masih terbuka: setelah ditutup, jam terkunci
 * untuk semua orang termasuk superadmin.
 */
class TicketWorkHoursService
{
    /** 999 jam 59 menit. */
    public const MAX_MINUTES = 59999;

    public function __construct(private TicketAssignmentService $assignment) {}

    public function canSet(User $user, Ticket $ticket): bool
    {
        return $this->blockedReason($user, $ticket) === null;
    }

    /** @return array{status:int,message:string}|null null = boleh */
    public function blockedReason(User $user, Ticket $ticket): ?array
    {
        if ($this->assignment->closeRole($user, $ticket) === null) {
            return ['status' => 403, 'message' => 'Hanya PIC, Team Lead divisi, atau admin yang bisa mengisi jam pengerjaan.'];
        }
        if ($this->isLocked($ticket)) {
            return ['status' => 422, 'message' => 'Jam pengerjaan hanya bisa diisi sebelum tiket ditutup.'];
        }
        if ($ticket->is_internal) {
            return ['status' => 422, 'message' => 'Tiket internal tidak memakai jam pengerjaan.'];
        }

        return null;
    }

    /**
     * Terkunci sejak tiket ditutup, dan tetap terkunci walau statusnya berubah lagi
     * lewat jalur lama PATCH /tickets/{id}/status: tiket yang pernah ditutup tidak
     * boleh dibuka hanya untuk mengganti jam yang menentukan penilaian SLA.
     */
    private function isLocked(Ticket $ticket): bool
    {
        if ($ticket->closed_at !== null) {
            return true;
        }
        if (in_array(strtolower(trim((string) $ticket->status)), PicPicker::CLOSED_STATUSES, true)) {
            return true;
        }

        return TicketEvent::query()->where('ticket_id', $ticket->getKey())->where('type', TicketEvent::CLOSED)->exists();
    }

    /**
     * Nilai yang sama persis tidak disimpan ulang dan tidak dicatat.
     *
     * @throws \DomainException kode = status HTTP
     */
    public function set(Ticket $ticket, User $actor, int $minutes, ?string $workDate, ?string $note): Ticket
    {
        $note = $note !== null && trim($note) !== '' ? trim($note) : null;

        return DB::transaction(function () use ($ticket, $actor, $minutes, $workDate, $note) {
            $this->lockAndCheck($ticket, $actor);

            $previous = $ticket->work_minutes;
            if ($previous === $minutes && $ticket->work_date?->toDateString() === $workDate && $ticket->work_note === $note) {
                return $ticket;
            }

            $ticket->update([
                'work_minutes' => $minutes,
                'work_date'    => $workDate,
                'work_note'    => $note,
                'work_by'      => $actor->id,
                'work_at'      => now(),
            ]);
            $ticket->unsetRelation('workBy');

            TicketEvent::record($ticket, TicketEvent::WORK_HOURS_SET, [
                'actor_id' => $actor->id,
                'note'     => $note,
                'meta'     => ['minutes' => $minutes, 'previous_minutes' => $previous, 'work_date' => $workDate],
            ]);

            return $ticket;
        });
    }

    /** @throws \DomainException kode = status HTTP */
    public function clear(Ticket $ticket, User $actor): Ticket
    {
        return DB::transaction(function () use ($ticket, $actor) {
            $this->lockAndCheck($ticket, $actor);

            $previous = $ticket->work_minutes;
            if ($previous === null) {
                return $ticket;
            }

            $ticket->update([
                'work_minutes' => null,
                'work_date'    => null,
                'work_note'    => null,
                'work_by'      => null,
                'work_at'      => null,
            ]);
            $ticket->unsetRelation('workBy');

            TicketEvent::record($ticket, TicketEvent::WORK_HOURS_CLEARED, [
                'actor_id' => $actor->id,
                'meta'     => ['previous_minutes' => $previous],
            ]);

            return $ticket;
        });
    }

    /** @return array{minutes:int,date:?string,note:?string,by_name:?string,at:?string}|null */
    public function payload(Ticket $ticket): ?array
    {
        if ($ticket->work_minutes === null) {
            return null;
        }

        return [
            'minutes' => $ticket->work_minutes,
            'date'    => $ticket->work_date?->toDateString(),
            'note'    => $ticket->work_note,
            'by_name' => $ticket->workBy?->name,
            'at'      => $ticket->work_at?->toISOString(),
        ];
    }

    /** "30 menit", "1 jam", "3 jam 30 menit". */
    public static function label(int $minutes): string
    {
        $hours = intdiv($minutes, 60);
        $rest = $minutes % 60;

        return implode(' ', array_filter([
            $hours ? "{$hours} jam" : null,
            $rest || !$hours ? "{$rest} menit" : null,
        ]));
    }

    /**
     * Aturan dicek ulang pada baris terbaru yang dikunci: tiket bisa saja
     * ditutup atau berganti PIC sejak pemeriksaan di controller.
     */
    private function lockAndCheck(Ticket $ticket, User $actor): void
    {
        $locked = Ticket::withoutGlobalScope(ExcludeInternalTickets::class)
            ->whereKey($ticket->getKey())->lockForUpdate()->firstOrFail();
        $ticket->setRawAttributes($locked->getAttributes(), true);

        if ($blocked = $this->blockedReason($actor, $ticket)) {
            throw new \DomainException($blocked['message'], $blocked['status']);
        }
    }
}
