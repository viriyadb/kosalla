<?php

namespace App\Services\Mention;

use App\Models\Project;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\TicketMention;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Mention rekan di catatan internal (fitur 14 fase 2).
 *
 * Mention ikut batas akses tiket yang sama (user 2026-12-08): yang bisa disebut
 * hanya orang yang memang boleh melihat tiket itu — anggota aktif semua tim
 * yang di-attach ke organisasi tiket, PM proyek tiket, CEO, dan superadmin.
 * Disebut TIDAK memberi akses baru. Id lain diabaikan diam-diam.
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

        $allowed = $this->candidates($ticket, $sender)->pluck('id')->all();
        $users = User::query()->whereIn('id', $ids->intersect($allowed))->get()->keyBy('id');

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
     * Orang yang bisa disebut di tiket ini oleh $me: anggota divisi tiket dulu,
     * lalu sisanya urut nama. `team` = label untuk daftar pilihan.
     *
     * @return Collection<int, array{id:int,name:string,team:string}>
     */
    public function candidates(Ticket $ticket, User $me): Collection
    {
        $rows = collect();

        // Anggota aktif tim aktif yang di-attach ke organisasi tiket (satu org bisa dua tim).
        DB::table('team_group_user as tgu')
            ->join('users as u', 'u.id', '=', 'tgu.user_id')
            ->join('team_groups as tg', 'tg.id', '=', 'tgu.team_group_id')
            ->join('organization_team_groups as otg', 'otg.team_group_id', '=', 'tgu.team_group_id')
            ->where('otg.organization_id', $ticket->organization_id)
            ->where('tgu.is_active', true)
            ->where('tg.is_active', true)
            ->whereIn('u.master_role_id', [1, 2])
            ->whereNull('u.deactivated_at')
            // Divisi tiket dulu supaya labelnya divisi tiket bila orangnya ada di dua tim.
            ->orderByRaw('CASE WHEN tgu.team_group_id = ? THEN 0 ELSE 1 END', [(int) $ticket->team_group_id])
            ->orderBy('tg.name')
            ->get(['u.id', 'u.name', 'tg.name as team', 'tgu.team_group_id'])
            ->each(function ($r) use ($rows, $ticket) {
                if (!$rows->has($r->id)) {
                    $rows->put($r->id, ['id' => (int) $r->id, 'name' => $r->name, 'team' => $r->team, '_own' => (int) $r->team_group_id === (int) $ticket->team_group_id]);
                }
            });

        // PM proyek tiket (fitur 12) — boleh membuka tiket proyeknya.
        if ($ticket->project_id) {
            $pm = User::query()->active()->find(Project::whereKey($ticket->project_id)->value('pm_user_id'));
            if ($pm && !$rows->has($pm->id)) {
                $rows->put($pm->id, ['id' => (int) $pm->id, 'name' => $pm->name, 'team' => 'PM proyek', '_own' => false]);
            }
        }

        // CEO dan superadmin melihat semua tiket.
        User::query()->active()
            ->where(fn ($q) => $q->where('master_role_id', 1)->orWhere(fn ($c) => $c->where('master_role_id', 2)->where('is_ceo', true)))
            ->get(['id', 'name', 'master_role_id'])
            ->each(function (User $u) use ($rows) {
                if (!$rows->has($u->id)) {
                    $rows->put($u->id, ['id' => (int) $u->id, 'name' => $u->name, // Revisi B9c: superadmin tanpa lonceng / Tiket Saya → hanya lewat email.
                        'team' => (int) $u->master_role_id === 1 ? 'Admin · hanya email' : 'CEO', '_own' => false]);
                }
            });

        return $rows
            ->forget((int) $me->id)
            ->sortBy(fn ($r) => [$r['_own'] ? 0 : 1, mb_strtolower($r['name'])])
            ->map(fn ($r) => ['id' => $r['id'], 'name' => $r['name'], 'team' => $r['team']])
            ->values();
    }
}
