<?php

namespace App\Services\Mention;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\TicketMention;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Mention rekan di catatan internal (fitur 14 fase 2).
 *
 * Yang bisa disebut: staf Viriya (master_role 1/2) selain pengirim. Id lain
 * diabaikan diam-diam. Yang disebut boleh membuka tiket itu (lihat
 * TicketAccessService::canView) dan tiketnya muncul di Tiket Saya.
 */
class MentionService
{
    /**
     * Simpan mention sebuah catatan internal.
     *
     * @param  array<int,mixed>  $userIds
     * @return Collection<int, User> yang benar-benar disebut, urut id masukan
     */
    public function record(Ticket $ticket, TicketComment $comment, User $sender, array $userIds): Collection
    {
        $ids = collect($userIds)
            ->map(fn ($id) => (int) $id)
            ->filter(fn ($id) => $id > 0 && $id !== (int) $sender->id)
            ->unique()
            ->values();

        if ($ids->isEmpty()) {
            return collect();
        }

        $users = User::query()
            ->whereIn('id', $ids)
            ->whereIn('master_role_id', [1, 2])
            ->active()
            ->get()
            ->keyBy('id');

        $mentioned = $ids->map(fn ($id) => $users->get($id))->filter()->values();

        foreach ($mentioned as $user) {
            TicketMention::create([
                'ticket_id'         => $ticket->id,
                'ticket_comment_id' => $comment->id,
                'user_id'           => $user->id,
                'mentioned_by'      => $sender->id,
            ]);
        }

        return $mentioned;
    }

    /**
     * Kandidat yang bisa disebut oleh $me, urut nama.
     *
     * @return Collection<int, array{id:int,name:string}>
     */
    public function candidates(User $me): Collection
    {
        return User::query()
            ->whereIn('master_role_id', [1, 2])
            ->active()
            ->where('id', '!=', $me->id)
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn (User $u) => ['id' => (int) $u->id, 'name' => $u->name])
            ->values();
    }

    public function isMentioned(User $user, Ticket $ticket): bool
    {
        return TicketMention::where('ticket_id', $ticket->id)->where('user_id', $user->id)->exists();
    }
}
