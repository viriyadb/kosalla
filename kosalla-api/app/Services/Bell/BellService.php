<?php

namespace App\Services\Bell;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\NotificationRecipientService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Lonceng notifikasi (fitur 16 fase 2). Terarah, bukan salinan email broadcast:
 * lihat tabel di docs/superpowers/specs/2026-12-08-g3-tahap2-lonceng-design.md.
 *
 * Disimpan di tabel bawaan `notifications` (type 'bell') langsung, tanpa
 * antrean, supaya langsung muncul. Pelaku, akun nonaktif, dan duplikat dibuang.
 */
class BellService
{
    public const TYPE = 'bell';
    public const RETENTION_DAYS = 90;

    public function __construct(private NotificationRecipientService $recipients) {}

    /**
     * @param  iterable<User|null>  $users
     */
    public function push(iterable $users, string $kind, Ticket $ticket, string $title, string $message, ?int $actorId = null): void
    {
        $seen = [];
        foreach ($users as $user) {
            if (!$user) {
                continue;
            }
            $id = (int) $user->id;
            if ($id === $actorId || isset($seen[$id]) || !$user->isActive()) {
                continue;
            }
            $seen[$id] = true;

            $user->notifications()->create([
                'id'   => (string) Str::uuid(),
                'type' => self::TYPE,
                'data' => [
                    'kind'          => $kind,
                    'title'         => $title,
                    'message'       => $message,
                    'ticket_id'     => (int) $ticket->id,
                    'ticket_number' => $ticket->ticket_number,
                ],
            ]);
        }
    }

    /** Dipanggil observer setiap kejadian riwayat tiket tercatat. */
    public function fromEvent(TicketEvent $event): void
    {
        try {
            $this->handleEvent($event);
        } catch (\Throwable $e) {
            // Lonceng tidak boleh menggagalkan penugasan / penutupan tiket.
            Log::error('[Bell] event gagal', ['event_id' => $event->id, 'err' => $e->getMessage()]);
        }
    }

    private function handleEvent(TicketEvent $event): void
    {
        // Tanpa scope: lonceng juga untuk tiket internal (ke RND).
        $ticket = Ticket::withoutGlobalScope(\App\Models\Scopes\ExcludeInternalTickets::class)->find($event->ticket_id);
        if (!$ticket) {
            return;
        }
        $actorId = $event->actor_id ? (int) $event->actor_id : null;
        $actorName = $actorId ? User::whereKey($actorId)->value('name') : null;
        $ref = $this->ref($ticket);

        switch ($event->type) {
            case TicketEvent::PIC_AUTO:
                $this->push([User::find($event->to_user_id)], 'assigned', $ticket, 'Tiket ditugaskan ke Anda', "{$ref} · {$ticket->subject}", $actorId);
                break;

            case TicketEvent::PIC_CHANGED:
                $to = User::find($event->to_user_id);
                $by = $actorName ? " · oleh {$actorName}" : '';
                $why = $event->reason ? " · alasan: {$event->reason}" : '';
                $this->push([$to], 'pic_changed', $ticket, 'PIC diganti ke Anda', "{$ref}{$by}{$why}", $actorId);
                if ($event->from_user_id) {
                    $now = $to ? " · PIC sekarang: {$to->name}" : '';
                    $this->push([User::find($event->from_user_id)], 'pic_moved', $ticket, 'Tiket dialihkan dari Anda', "{$ref}{$now}", $actorId);
                }
                break;

            case TicketEvent::TRANSFERRED:
                // Dilempar ke divisi lain: PIC lama diberi tahu (PIC baru dapat dari pic_auto).
                if ($event->from_user_id) {
                    $team = $event->to_team_group_id ? \App\Models\TeamGroup::whereKey($event->to_team_group_id)->value('name') : null;
                    $to = $team ? " · dilempar ke {$team}" : '';
                    $by = $actorName ? " oleh {$actorName}" : '';
                    $why = $event->note ? " · alasan: {$event->note}" : '';
                    $this->push([User::find($event->from_user_id)], 'pic_moved', $ticket, 'Tiket dialihkan dari Anda', "{$ref}{$to}{$by}{$why}", $actorId);
                }
                break;

            case TicketEvent::PM_QUEUED:
                $this->push([User::find($event->to_user_id)], 'pm_queued', $ticket, 'Tiket baru menunggu distribusi', "{$ref} · {$ticket->subject}", $actorId);
                break;

            case TicketEvent::PIC_WAITING:
                $teamId = (int) ($event->to_team_group_id ?: $ticket->team_group_id);
                if ($teamId) {
                    $this->push($this->recipients->divisionLeads($teamId, (int) $ticket->organization_id), 'waiting', $ticket, 'Tiket menunggu PIC', "{$ref} · belum ada anggota divisi yang tersedia", $actorId);
                }
                break;

            case TicketEvent::CLOSED:
                $by = $actorName ? " · ditutup oleh {$actorName}" : '';
                $this->push([User::find($ticket->created_by), User::find($ticket->assigned_to)], 'closed', $ticket, 'Tiket ditutup', "{$ref}{$by}", $actorId);
                break;
        }
    }

    /**
     * Balasan publik → pihak seberang; catatan internal → hanya yang disebut.
     *
     * @param  Collection<int,User>  $mentioned
     */
    public function fromComment(Ticket $ticket, TicketComment $comment, User $sender, Collection $mentioned): void
    {
        try {
            $ref = $this->ref($ticket);
            $excerpt = Str::limit(trim(preg_replace('/\s+/', ' ', html_entity_decode(strip_tags((string) $comment->body)))), 120);
            $actorId = (int) $sender->id;

            if ($comment->is_internal) {
                $this->push($mentioned, 'mention', $ticket, "Anda disebut oleh {$sender->name}", "{$ref} · \"{$excerpt}\"", $actorId);

                return;
            }

            if (!in_array((int) $sender->master_role_id, [1, 2], true)) {
                // Customer membalas → PIC; tiket tanpa PIC → Team Lead divisinya.
                $to = $ticket->assigned_to
                    ? [User::find($ticket->assigned_to)]
                    : ($ticket->team_group_id ? $this->recipients->divisionLeads((int) $ticket->team_group_id, (int) $ticket->organization_id) : []);
                $this->push($to, 'customer_reply', $ticket, 'Customer membalas', "{$ref} · {$sender->name}: \"{$excerpt}\"", $actorId);

                // Revisi B1: PIC sedang tidak tersedia → Team Lead divisi ikut diberi tahu.
                $leads = $this->recipients->leadsWhenPicAway($ticket);
                if ($leads->isNotEmpty()) {
                    $label = $this->recipients->picAwayLabel($ticket);
                    $pic = User::whereKey($ticket->assigned_to)->value('name') ?? 'PIC';
                    $this->push($leads, 'customer_reply_away', $ticket, "Customer membalas · PIC sedang {$label}", "{$ref} · {$pic} {$label}. Balas atau alihkan tiket ini.", $actorId);
                }

                return;
            }

            $this->push([User::find($ticket->created_by)], 'viriya_reply', $ticket, 'Viriya membalas tiket Anda', "{$ref} · \"{$excerpt}\"", $actorId);
        } catch (\Throwable $e) {
            Log::error('[Bell] komentar gagal', ['comment_id' => $comment->id, 'err' => $e->getMessage()]);
        }
    }

    private function ref(Ticket $ticket): string
    {
        return $ticket->ticket_number ?: "#{$ticket->id}";
    }
}
