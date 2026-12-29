<?php

namespace App\Services;

use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Render riwayat tiket (fitur 11) jadi item timeline berbahasa Indonesia.
 *
 * Dua tampilan:
 * - staf Viriya (superadmin/viriyastaff): semua kejadian lengkap dengan alasan;
 * - customer: hanya kejadian yang aman (dibuat, ditangani siapa, ditutup,
 *   dibuka kembali) TANPA alasan, divisi, catatan internal, atau pelaku
 *   kejadian PIC (actor null untuk pic_*).
 *
 * Penyaringan dilakukan di sini (server), bukan di FE.
 *
 * Item: { id, type, at, title, detail, actor: {id,name}|null }
 */
class TicketHistoryService
{
    private const CUSTOMER_TYPES = [
        TicketEvent::CREATED,
        TicketEvent::PM_QUEUED,
        TicketEvent::PIC_AUTO,
        TicketEvent::PIC_CHANGED,
        TicketEvent::CLOSED,
        TicketEvent::REOPENED,
        TicketEvent::REPORTER_CHANGED,
    ];

    private const CLOSE_ROLE_LABEL = [
        'pic' => 'PIC',
        'lead' => 'Team Lead',
        'superadmin' => 'Admin',
    ];

    /** Tampilan sesuai peran user (internal = 1/2). */
    public function forUser(Ticket $ticket, User $user): array
    {
        return in_array((int) $user->master_role_id, [1, 2], true)
            ? $this->forStaff($ticket)
            : $this->forCustomer($ticket);
    }

    public function forStaff(Ticket $ticket): array
    {
        $events = $this->events($ticket);
        [$users, $teams] = $this->lookups($events);

        return $events->map(fn (TicketEvent $e) => $this->item(
            $e,
            $this->staffTitle($e, $users, $teams),
            $this->staffDetail($e, $users, $teams),
            $users,
        ))->values()->all();
    }

    public function forCustomer(Ticket $ticket): array
    {
        $events = $this->events($ticket)
            ->filter(fn (TicketEvent $e) => in_array($e->type, self::CUSTOMER_TYPES, true));
        [$users] = $this->lookups($events);

        // Revisi B13: hanya PIC terakhir yang disebut namanya; pergantian sebelumnya internal.
        $lastPicEventId = $events
            ->filter(fn (TicketEvent $e) => in_array($e->type, [TicketEvent::PIC_AUTO, TicketEvent::PIC_CHANGED], true))
            ->last()?->id;

        return $events->map(function (TicketEvent $e) use ($users, $lastPicEventId) {
            $title = str_starts_with($e->type, 'pic_') && $e->id !== $lastPicEventId
                ? 'Ditangani tim Viriya'
                : $this->customerTitle($e, $users);
            $item = $this->item($e, $title, null, $users);

            // Siapa yang memilih/mengganti PIC (Team Lead) adalah info internal.
            if (str_starts_with($e->type, 'pic_')) {
                $item['actor'] = null;
            }

            return $item;
        })->values()->all();
    }

    /** @return Collection<int, TicketEvent> */
    private function events(Ticket $ticket): Collection
    {
        return TicketEvent::query()
            ->where('ticket_id', $ticket->id)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
    }

    /** Muat nama user & tim sekali (hindari N+1). */
    private function lookups(Collection $events): array
    {
        $userIds = $events->flatMap(fn ($e) => [$e->actor_id, $e->from_user_id, $e->to_user_id])
            ->filter()->unique()->values();
        $teamIds = $events->flatMap(fn ($e) => [$e->from_team_group_id, $e->to_team_group_id])
            ->filter()->unique()->values();

        $users = $userIds->isEmpty() ? collect() : User::whereIn('id', $userIds)->pluck('name', 'id');
        $teams = $teamIds->isEmpty() ? collect() : TeamGroup::whereIn('id', $teamIds)->pluck('name', 'id');

        return [$users, $teams];
    }

    private function item(TicketEvent $e, string $title, ?string $detail, Collection $users): array
    {
        return [
            'id'     => $e->id,
            'type'   => $e->type,
            'at'     => $e->created_at?->toISOString(),
            'title'  => $title,
            'detail' => $detail,
            'actor'  => $e->actor_id
                ? ['id' => (int) $e->actor_id, 'name' => $this->userName($e->actor_id, $users)]
                : null,
        ];
    }

    private function userName(?int $id, Collection $users): string
    {
        if (!$id) {
            return 'Sistem';
        }

        return $users[$id] ?? '(pengguna dihapus)';
    }

    private function teamName(?int $id, Collection $teams): string
    {
        if (!$id) {
            return '-';
        }

        return $teams[$id] ?? '(divisi dihapus)';
    }

    private function staffTitle(TicketEvent $e, Collection $users, Collection $teams): string
    {
        $actor = $this->userName($e->actor_id, $users);

        return match ($e->type) {
            TicketEvent::CREATED     => "Tiket dibuat oleh {$actor}",
            TicketEvent::DISTRIBUTED => 'Masuk ' . $this->teamName($e->to_team_group_id, $teams),
            TicketEvent::PIC_AUTO    => 'PIC otomatis: ' . $this->userName($e->to_user_id, $users),
            TicketEvent::PIC_WAITING => 'Menunggu PIC di ' . $this->teamName($e->to_team_group_id, $teams),
            TicketEvent::PIC_CHANGED => $e->from_user_id
                ? 'PIC diganti: ' . $this->userName($e->from_user_id, $users) . ' → ' . $this->userName($e->to_user_id, $users)
                : 'PIC ditetapkan: ' . $this->userName($e->to_user_id, $users),
            TicketEvent::TRANSFERRED => 'Dilempar ke ' . $this->teamName($e->to_team_group_id, $teams) . " oleh {$actor}",
            TicketEvent::CLOSED      => "Ditutup oleh {$actor}" . $this->closeRole($e),
            TicketEvent::REOPENED    => "Dibuka kembali oleh {$actor}",
            TicketEvent::PM_QUEUED   => 'Masuk antrean Distribusi Tiket',
            TicketEvent::REPORTER_CHANGED => 'Pelapor dipindah: ' . $this->userName($e->from_user_id, $users) . ' → ' . $this->userName($e->to_user_id, $users),
            TicketEvent::WORK_HOURS_SET => $this->workHoursTitle($e) . " oleh {$actor}",
            TicketEvent::WORK_HOURS_CLEARED => "Jam pengerjaan dihapus oleh {$actor}",
            default                  => $e->type,
        };
    }

    private function staffDetail(TicketEvent $e, Collection $users, Collection $teams): ?string
    {
        $note = $e->note !== null && trim($e->note) !== '' ? trim($e->note) : null;

        return match ($e->type) {
            TicketEvent::PIC_CHANGED => implode(' · ', array_filter([
                'Oleh ' . $this->userName($e->actor_id, $users),
                $e->reason ? "alasan: {$e->reason}" : null,
                $note,
            ])),
            TicketEvent::TRANSFERRED => implode(' · ', array_filter([
                $e->from_team_group_id ? 'Dari ' . $this->teamName($e->from_team_group_id, $teams) : null,
                $note ? "alasan: {$note}" : null,
            ])) ?: null,
            TicketEvent::CLOSED, TicketEvent::REOPENED => $note,
            TicketEvent::PM_QUEUED => 'PM: ' . $this->userName($e->to_user_id, $users),
            TicketEvent::WORK_HOURS_SET => implode(' · ', array_filter([
                !empty($e->meta['work_date'])
                    ? 'Dikerjakan ' . Carbon::parse($e->meta['work_date'])->locale('id')->translatedFormat('j M Y')
                    : null,
                $note,
            ])) ?: null,
            default => $note,
        };
    }

    private function customerTitle(TicketEvent $e, Collection $users): string
    {
        $actor = $this->userName($e->actor_id, $users);

        return match ($e->type) {
            TicketEvent::CREATED     => "Tiket dibuat oleh {$actor}",
            TicketEvent::PM_QUEUED   => 'Tiket diterima tim Viriya',
            TicketEvent::PIC_AUTO    => 'Tiket ditangani ' . $this->userName($e->to_user_id, $users),
            TicketEvent::PIC_CHANGED => 'Tiket kini ditangani ' . $this->userName($e->to_user_id, $users),
            TicketEvent::CLOSED      => "Ditutup oleh {$actor}",
            TicketEvent::REOPENED    => "Dibuka kembali oleh {$actor}",
            TicketEvent::REPORTER_CHANGED => 'Pelapor kini ' . $this->userName($e->to_user_id, $users),
            default                  => $e->type,
        };
    }

    private function workHoursTitle(TicketEvent $e): string
    {
        $label = TicketWorkHoursService::label((int) ($e->meta['minutes'] ?? 0));
        $previous = $e->meta['previous_minutes'] ?? null;

        if ($previous === null) {
            return "Jam pengerjaan diisi: {$label}";
        }

        // Bisa juga hanya tanggal/catatan yang berubah: lamanya cukup disebut sekali.
        return (int) $previous === (int) $e->meta['minutes']
            ? "Jam pengerjaan diubah: {$label}"
            : 'Jam pengerjaan diubah: ' . TicketWorkHoursService::label((int) $previous) . " → {$label}";
    }

    private function closeRole(TicketEvent $e): string
    {
        $as = is_array($e->meta) ? ($e->meta['as'] ?? null) : null;

        return isset(self::CLOSE_ROLE_LABEL[$as]) ? ' (' . self::CLOSE_ROLE_LABEL[$as] . ')' : '';
    }
}
