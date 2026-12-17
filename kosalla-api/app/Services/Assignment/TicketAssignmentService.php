<?php

namespace App\Services\Assignment;

use App\Models\MasterProduct;
use App\Models\Project;
use App\Models\Scopes\ExcludeInternalTickets;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\ProductHandlerService;
use App\Services\TicketTransferService;
use Illuminate\Support\Facades\DB;

/**
 * Penugasan tiket (fitur 9 fase 2) + pencatatan riwayat (fitur 11).
 *
 * Satu-satunya tempat yang MENULIS assigned_to / team_group_id /
 * assigned_at / assignment_waiting_since, supaya setiap perubahan tercatat
 * di ticket_events. Dipakai oleh store tiket, lempar tiket, ganti PIC, dan
 * sweep tiket menunggu. Tahap berikutnya (ketersediaan, routing PM) memakai
 * autoAssign()/changePic() yang sama.
 */
class TicketAssignmentService
{
    public const SOURCE_CREATE = 'create';
    public const SOURCE_TRANSFER = 'transfer';
    public const SOURCE_SWEEP = 'sweep';
    public const SOURCE_PM = 'pm';

    public const CLOSE_FORBIDDEN = 'Hanya PIC atau Team Lead divisi ini yang bisa menutup tiket.';

    public const CHANGE_FORBIDDEN = 'Hanya Team Lead divisi ini yang bisa mengganti PIC.';

    /** Alasan ganti PIC (mockup f1). 'Lainnya' wajib disertai catatan. */
    public const CHANGE_REASONS = [
        'Butuh keahlian khusus',
        'Beban kerja',
        'Cuti',
        'Sakit',
        'Dinas luar',
        'Lainnya',
    ];

    public function __construct(
        private PicPicker $picker,
        private ProductHandlerService $products,
        private TicketTransferService $transfers,
    ) {}

    /**
     * Dipanggil DI DALAM transaksi pembuatan tiket, setelah Ticket::create.
     * Catat "dibuat", tentukan divisi dari produk, lalu pilih PIC.
     * Mengembalikan hasil pemilihan, atau null bila tiket tidak punya divisi.
     */
    public function assignOnCreate(Ticket $ticket, User $creator): ?PicPickResult
    {
        $product = $this->productOf($ticket);

        $project = $ticket->project_id ? Project::find($ticket->project_id) : null;

        TicketEvent::record($ticket, TicketEvent::CREATED, [
            'actor_id' => $creator->id,
            'note'     => implode(' · ', array_filter([
                $product ? "Produk {$product->name}" : null,
                $project ? "proyek {$project->name}" : null,
                $ticket->priority ? "prioritas {$ticket->priority}" : null,
            ])) ?: null,
        ]);

        // Routing via PM (fitur 12): proyek ber-PM → antrean Distribusi Tiket,
        // divisi dipilih PM nanti. Produk tidak dipakai untuk divisi.
        // PM yang sudah nonaktif dilewati: tiket diarahkan lewat divisi produk
        // seperti proyek tanpa PM, supaya tidak menggantung di antrean.
        $pmInactive = false;
        if ($project?->pm_user_id) {
            // Proyek SATU divisi + produk ditangani divisi itu: tidak ada yang
            // perlu dipilih PM → langsung ke divisi tersebut. Produk divisi lain
            // (masalah di luar proyek) tetap ke PM dulu.
            $projectTeamIds = DB::table('project_team_groups')->where('project_id', $project->id)
                ->pluck('team_group_id')->map(fn ($id) => (int) $id)->all();
            if (count($projectTeamIds) === 1 && $this->productTeamId($ticket) === $projectTeamIds[0]) {
                return $this->routeByProduct($ticket, "Proyek {$project->name} hanya satu divisi"
                    . ($product ? " · produk {$product->name}" : ''));
            }

            if (User::find($project->pm_user_id)?->isActive()) {
                TicketEvent::record($ticket, TicketEvent::PM_QUEUED, [
                    'to_user_id' => $project->pm_user_id,
                    'note'       => "Proyek {$project->name}",
                ]);

                return null;
            }
            $pmInactive = true;
        }

        return $this->routeByProduct($ticket, implode(' · ', array_filter([
            $pmInactive ? "PM proyek {$project->name} nonaktif" : null,
            $product ? "Dari produk {$product->name}" : null,
        ])) ?: null);
    }

    /**
     * Arahkan tiket ke divisi produknya lalu pilih PIC otomatis. Dipakai saat
     * tiket dibuat dan saat PM proyek dilepas (revisi B5). Produk tanpa divisi
     * → null, tiket tetap tanpa divisi.
     */
    public function routeByProduct(Ticket $ticket, ?string $note): ?PicPickResult
    {
        $team = $ticket->inventory_item_id
            ? $this->products->resolveTeamGroup((int) $ticket->inventory_item_id, (int) $ticket->organization_id)
            : null;

        if (!$team) {
            return null;
        }

        $ticket->team_group_id = $team->id;
        $ticket->save();

        TicketEvent::record($ticket, TicketEvent::DISTRIBUTED, [
            'to_team_group_id' => $team->id,
            'note'             => $note,
        ]);

        return $this->autoAssign($ticket, self::SOURCE_CREATE);
    }

    /**
     * Pilih PIC otomatis di divisi tiket (ticket.team_group_id) dan simpan.
     * Ada kandidat → pic_auto. Tidak ada → tiket menunggu (pic_waiting), kecuali
     * $recordWaiting=false (dipakai sweep agar riwayat tidak penuh "menunggu").
     *
     * Baris tiket dikunci (FOR UPDATE) dan dibaca ulang dulu, baru kunci divisi
     * (urutan kunci sama dengan changePic/transfer: baris → divisi). $ticket
     * disegarkan dari baris terkunci.
     *
     * SOURCE_SWEEP: berhenti (null, tanpa menulis apa pun) bila sejak dimuat
     * sweep tiket sudah tidak menunggu lagi — sudah ditutup, sudah punya PIC,
     * assignment_waiting_since kosong, atau pindah divisi. Sumber lain tidak
     * pernah mengembalikan null.
     */
    public function autoAssign(Ticket $ticket, string $source, bool $recordWaiting = true): ?PicPickResult
    {
        $expectedTeamId = (int) $ticket->team_group_id;

        return DB::transaction(function () use ($ticket, $expectedTeamId, $source, $recordWaiting) {
            if (!$this->lockTicket($ticket)) {
                return null;
            }

            if ($source === self::SOURCE_SWEEP && !$this->stillWaiting($ticket, $expectedTeamId)) {
                return null;
            }

            $teamId = (int) $ticket->team_group_id;
            $this->lockDivision($teamId);

            $result = $this->picker->pick($teamId);
            $meta = ['source' => $source, 'candidates' => $result->candidates];

            if ($result->user) {
                $ticket->forceFill([
                    'assigned_to'              => $result->user->id,
                    'assigned_at'              => now(),
                    'assignment_waiting_since' => null,
                ])->save();

                TicketEvent::record($ticket, TicketEvent::PIC_AUTO, [
                    'to_user_id'       => $result->user->id,
                    'to_team_group_id' => $teamId,
                    'note'             => $result->note,
                    'meta'             => $meta,
                ]);

                return $result;
            }

            $ticket->forceFill([
                'assigned_to'              => null,
                'assigned_at'              => null,
                'assignment_waiting_since' => $ticket->assignment_waiting_since ?? now(),
            ])->save();

            if ($recordWaiting) {
                TicketEvent::record($ticket, TicketEvent::PIC_WAITING, [
                    'to_team_group_id' => $teamId,
                    'note'             => $result->note,
                    'meta'             => $meta,
                ]);
            }

            return $result;
        });
    }

    /** Tiket (baris terbaru) masih menunggu PIC di divisi yang sama. */
    private function stillWaiting(Ticket $ticket, int $expectedTeamId): bool
    {
        return !$this->isClosed($ticket)
            && !$ticket->assigned_to
            && $ticket->assignment_waiting_since !== null
            && $expectedTeamId > 0
            && (int) $ticket->team_group_id === $expectedTeamId;
    }

    /**
     * Kunci baris tiket (SELECT ... FOR UPDATE) dan segarkan $ticket dari
     * baris itu. Harus dipanggil di dalam transaksi. false = tiket hilang.
     */
    /**
     * Routing via PM (fitur 12): PM memilih divisi tiket di antreannya, lalu
     * PIC dipilih otomatis di divisi itu. Validasi bisnis dilempar sebagai
     * \DomainException (pesan siap tampil); otorisasi PM dicek controller.
     */
    public function distributeByPm(Ticket $ticket, User $pm, int $teamGroupId): ?PicPickResult
    {
        return DB::transaction(function () use ($ticket, $pm, $teamGroupId) {
            if (!$this->lockTicket($ticket) || $this->isClosed($ticket) || $ticket->team_group_id || $ticket->assigned_to) {
                throw new \DomainException('Tiket ini sudah didistribusikan.');
            }

            $teamIds = DB::table('project_team_groups')
                ->where('project_id', $ticket->project_id)
                ->pluck('team_group_id')
                ->map(fn ($id) => (int) $id)
                ->all();
            // Masalah di luar proyek (mis. produk Oracle di proyek gudang): PM
            // boleh meneruskan ke divisi PRODUK tiket walau bukan divisi proyek.
            $productTeamId = $this->productTeamId($ticket);
            $byProduct = $productTeamId === $teamGroupId && !in_array($teamGroupId, $teamIds, true);
            if (!in_array($teamGroupId, $teamIds, true) && !$byProduct) {
                throw new \DomainException('Divisi harus salah satu divisi proyek ini.');
            }

            $ticket->forceFill(['team_group_id' => $teamGroupId, 'last_activity_at' => now()])->save();

            TicketEvent::record($ticket, TicketEvent::DISTRIBUTED, [
                'actor_id'         => $pm->id,
                'to_team_group_id' => $teamGroupId,
                'note'             => $byProduct
                    ? 'Diteruskan PM sesuai produk (di luar divisi proyek)'
                    : 'Dipilih PM dari ' . count($teamIds) . ' divisi proyek',
            ]);

            return $this->autoAssign($ticket, self::SOURCE_PM);
        });
    }

    /** Divisi yang menangani produk tiket (aturan routing produk biasa), atau null. */
    public function productTeamId(Ticket $ticket): ?int
    {
        if (!$ticket->inventory_item_id) {
            return null;
        }
        $team = $this->products->resolveTeamGroup((int) $ticket->inventory_item_id, (int) $ticket->organization_id);

        return $team ? (int) $team->id : null;
    }

    private function lockTicket(Ticket $ticket): bool
    {
        // Tanpa scope: tiket internal (ke RND) juga dikunci & ditugaskan di sini.
        $locked = Ticket::withoutGlobalScope(ExcludeInternalTickets::class)
            ->whereKey($ticket->getKey())->lockForUpdate()->first();
        if (!$locked) {
            return false;
        }

        $ticket->setRawAttributes($locked->getAttributes(), true);

        return true;
    }

    /**
     * Boleh mengganti PIC (izin saja, tanpa melihat status): Team Lead aktif
     * divisi tiket, atau superadmin.
     *
     * Tiket belum terdistribusi (tanpa divisi & tanpa PIC) — keputusan user
     * 2026-12-07: Team Lead tim aktif mana pun yang di-attach ke organisasi
     * tiket boleh memilih PIC. Superadmin tidak berubah (tiket tanpa divisi →
     * tidak bisa memilih PIC kecuali ia juga Team Lead tim tersebut).
     */
    public function mayChangePic(User $user, Ticket $ticket): bool
    {
        if ($this->primaryDivisionId($ticket) === null) {
            return $this->isUndistributed($ticket)
                && in_array((int) $user->master_role_id, [1, 2], true)
                && !empty($this->orgLeadTeamIds($user, $ticket));
        }

        return (int) $user->master_role_id === 1 || $this->isDivisionLead($user, $ticket);
    }

    /** Tiket tanpa divisi dan tanpa PIC (belum didistribusikan ke siapa pun). */
    public function isUndistributed(Ticket $ticket): bool
    {
        return !$ticket->team_group_id && !$ticket->assigned_to;
    }

    /**
     * Tim AKTIF yang di-attach ke organisasi tiket tempat $user menjadi Team
     * Lead aktif, urut id.
     *
     * @return array<int,int>
     */
    public function orgLeadTeamIds(User $user, Ticket $ticket): array
    {
        return DB::table('team_group_user')
            ->join('organization_team_groups', 'organization_team_groups.team_group_id', '=', 'team_group_user.team_group_id')
            ->join('team_groups', 'team_groups.id', '=', 'team_group_user.team_group_id')
            ->where('organization_team_groups.organization_id', $ticket->organization_id)
            ->where('team_group_user.user_id', $user->id)
            ->where('team_group_user.role', 'team-lead')
            ->where('team_group_user.is_active', true)
            ->where('team_groups.is_active', true)
            ->orderBy('team_group_user.team_group_id')
            ->distinct()
            ->pluck('team_group_user.team_group_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /**
     * Divisi asal kandidat PIC bagi $actor: divisi utama tiket; tiket belum
     * terdistribusi → tim yang dipimpin $actor di organisasi tiket.
     *
     * @return array<int,int>
     */
    public function picTeamIds(User $actor, Ticket $ticket): array
    {
        $primary = $this->primaryDivisionId($ticket);
        if ($primary !== null) {
            return [$primary];
        }

        return $this->isUndistributed($ticket) ? $this->orgLeadTeamIds($actor, $ticket) : [];
    }

    /** Izin + tiket masih aktif (dipakai flag can_change_pic). */
    public function canChangePic(User $user, Ticket $ticket): bool
    {
        return !$this->isClosed($ticket) && $this->mayChangePic($user, $ticket);
    }

    /**
     * Divisi utama tiket: team_group_id, atau (tiket lama) tim penanganan
     * pertama yang diturunkan dari handler. null = tiket tanpa divisi.
     */
    public function primaryDivisionId(Ticket $ticket): ?int
    {
        $ids = $this->divisionIds($ticket);

        return $ids[0] ?? null;
    }

    /**
     * Ganti PIC oleh Team Lead/superadmin. Validasi bisnis dilempar sebagai
     * \DomainException (pesan siap tampil). Mengembalikan PIC lama (atau null).
     *
     * Tiket lama tanpa team_group_id: divisi turunan ikut disimpan, supaya
     * riwayat dan pemeriksaan berikutnya memakai divisi yang sama.
     *
     * Tiket belum terdistribusi: team_group_id diisi tim Team Lead tempat PIC
     * baru berada (beberapa tim → id terkecil) dan dicatat "distributed"
     * (actor = Team Lead), lalu tiket kembali ke alur normal.
     */
    public function changePic(Ticket $ticket, User $actor, int $newUserId, string $reason, ?string $note): ?User
    {
        $note = $note !== null && trim($note) !== '' ? trim($note) : null;

        // Validasi dan penulisan memakai baris yang dikunci (FOR UPDATE), supaya
        // tidak bentrok dengan sweep/lempar/ganti PIC lain yang berjalan bersamaan.
        $oldUserId = DB::transaction(function () use ($ticket, $actor, $newUserId, $reason, $note) {
            if (!$this->lockTicket($ticket) || $this->isClosed($ticket)) {
                throw new \DomainException('Tiket sudah ditutup.');
            }

            // Izin dicek ulang pada baris terbaru (tiket bisa saja baru
            // mendapat divisi/PIC sejak pemeriksaan di controller).
            if (!$this->mayChangePic($actor, $ticket)) {
                throw new \DomainException(self::CHANGE_FORBIDDEN);
            }

            $wasUndistributed = $this->isUndistributed($ticket);
            $teamId = $this->memberTeamId($this->picTeamIds($actor, $ticket), $newUserId);
            if ($teamId === null) {
                throw new \DomainException('PIC baru harus anggota aktif divisi ini.');
            }

            if ((int) $ticket->assigned_to === $newUserId) {
                throw new \DomainException('Orang ini sudah menjadi PIC.');
            }

            $oldUserId = $ticket->assigned_to ? (int) $ticket->assigned_to : null;

            if ($wasUndistributed) {
                TicketEvent::record($ticket, TicketEvent::DISTRIBUTED, [
                    'actor_id'         => $actor->id,
                    'to_team_group_id' => $teamId,
                    'note'             => 'Ditetapkan Team Lead saat memilih PIC',
                ]);
            }

            $ticket->forceFill([
                'team_group_id'            => $teamId,
                'assigned_to'              => $newUserId,
                'assigned_at'              => now(),
                'assignment_waiting_since' => null,
                'last_activity_at'         => now(),
            ])->save();

            TicketEvent::record($ticket, TicketEvent::PIC_CHANGED, [
                'actor_id'         => $actor->id,
                'from_user_id'     => $oldUserId,
                'to_user_id'       => $newUserId,
                'to_team_group_id' => $teamId,
                'reason'           => $reason,
                'note'             => $note,
            ]);

            return $oldUserId;
        });

        return $oldUserId ? User::find($oldUserId) : null;
    }

    /**
     * Tim pertama (urut $teamIds) tempat $userId menjadi kandidat PIC
     * (anggota aktif divisi aktif, staf Viriya). null = bukan kandidat.
     *
     * @param  array<int,int>  $teamIds
     */
    private function memberTeamId(array $teamIds, int $userId): ?int
    {
        foreach ($teamIds as $teamId) {
            if (collect($this->picker->candidates($teamId))->contains(fn ($c) => $c['user_id'] === $userId)) {
                return $teamId;
            }
        }

        return null;
    }

    /**
     * Boleh menutup (izin, tidak melihat status): PIC tiket, Team Lead aktif
     * divisi tiket, atau superadmin. Tiket belum terdistribusi: Team Lead tim
     * aktif mana pun yang di-attach ke organisasi tiket (keputusan user
     * 2026-12-07).
     */
    public function canClose(User $user, Ticket $ticket): bool
    {
        return $this->closeRole($user, $ticket) !== null;
    }

    /** 'superadmin' | 'pic' | 'lead' | null (tidak boleh). */
    public function closeRole(User $user, Ticket $ticket): ?string
    {
        if ((int) $user->master_role_id === 1) {
            return 'superadmin';
        }
        if ((int) $user->master_role_id !== 2) {
            return null;
        }
        if ($ticket->assigned_to && (int) $ticket->assigned_to === (int) $user->id) {
            return 'pic';
        }

        if ($this->isDivisionLead($user, $ticket)) {
            return 'lead';
        }

        return $this->isUndistributed($ticket) && !empty($this->orgLeadTeamIds($user, $ticket)) ? 'lead' : null;
    }

    public function isClosed(Ticket $ticket): bool
    {
        return in_array(strtolower((string) $ticket->status), PicPicker::CLOSED_STATUSES, true);
    }

    /**
     * Ringkasan penugasan untuk detail tiket (staf saja), diturunkan dari
     * kejadian penugasan terakhir. Tiket lama tanpa riwayat → state 'none'.
     *
     * @return array{state:string,team:?array,pic:?array,at:?string,reason:?string,by:?array,candidates:?array}
     */
    public function summary(Ticket $ticket): array
    {
        $last = TicketEvent::query()
            ->where('ticket_id', $ticket->id)
            ->whereIn('type', TicketEvent::ASSIGNMENT_TYPES)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->first();

        $teamId = $ticket->team_group_id ?: ($this->divisionIds($ticket)[0] ?? null);
        $team = $teamId ? \App\Models\TeamGroup::find($teamId, ['id', 'name']) : null;
        $pic = $ticket->assigned_to ? User::find($ticket->assigned_to, ['id', 'name']) : null;

        $state = match ($last?->type) {
            TicketEvent::PIC_AUTO    => 'auto',
            TicketEvent::PIC_CHANGED => 'manual',
            TicketEvent::PIC_WAITING => 'waiting',
            TicketEvent::PM_QUEUED   => 'pm',
            default                  => 'none',
        };

        $reason = match ($state) {
            'manual' => implode(' · ', array_filter([$last->reason, $last->note ? trim($last->note) : null])) ?: null,
            'auto', 'waiting' => $last->note,
            'pm' => 'Menunggu PM ' . (User::find($last->to_user_id, ['id', 'name'])?->name ?? '') . ' memilih divisi.',
            default => null,
        };

        $by = null;
        if ($state === 'manual' && $last->actor_id) {
            $actor = User::find($last->actor_id, ['id', 'name']);
            $by = $actor ? ['id' => (int) $actor->id, 'name' => $actor->name] : null;
        }

        return [
            'state'      => $state,
            'team'       => $team ? ['id' => (int) $team->id, 'name' => $team->name] : null,
            'pic'        => $pic ? ['id' => (int) $pic->id, 'name' => $pic->name] : null,
            'at'         => $last?->created_at?->toISOString(),
            'reason'     => $reason,
            'by'         => $by,
            'candidates' => in_array($state, ['auto', 'waiting'], true) ? ($last->meta['candidates'] ?? []) : null,
        ];
    }

    /**
     * Lempar tiket ke divisi lain: pindahkan team_group_id, catat "dilempar",
     * lalu pilih PIC otomatis di divisi tujuan. Validasi tim tujuan & izin
     * tetap di TicketTransferService/controller.
     */
    public function transfer(Ticket $ticket, User $actor, int $toTeamGroupId, string $note): PicPickResult
    {
        return DB::transaction(function () use ($ticket, $actor, $toTeamGroupId, $note) {
            // Kunci + baca ulang baris dulu (urutan kunci: baris → divisi).
            $this->lockTicket($ticket);

            $fromTeamId = $this->primaryDivisionId($ticket);
            $fromUserId = $ticket->assigned_to ? (int) $ticket->assigned_to : null;

            $ticket->forceFill([
                'team_group_id'    => $toTeamGroupId,
                'last_activity_at' => now(),
            ])->save();

            TicketEvent::record($ticket, TicketEvent::TRANSFERRED, [
                'actor_id'           => $actor->id,
                'from_user_id'       => $fromUserId,
                'from_team_group_id' => $fromTeamId,
                'to_team_group_id'   => $toTeamGroupId,
                'note'               => trim($note),
            ]);

            return $this->autoAssign($ticket, self::SOURCE_TRANSFER);
        });
    }

    /**
     * Team Lead aktif divisi tiket. Tiket lama tanpa team_group_id memakai
     * tim penanganan turunan (TicketTransferService::currentHandlingTeamIds).
     */
    /**
     * Revisi B4: balasan publik staf yang BUKAN PIC dan BUKAN Team Lead aktif
     * divisi tiket (CEO, PM, superadmin, staf lain) dianggap "Masih kami
     * kerjakan", supaya giliran tetap di Viriya sampai PIC/TL membalas.
     * Tiket tanpa PIC: tidak dipaksa (pengirim dianggap mengerjakan).
     */
    public function replyCountsAsHold(User $user, Ticket $ticket): bool
    {
        if (!$ticket->assigned_to || !in_array((int) $user->master_role_id, [1, 2], true)) {
            return false;
        }
        if ((int) $ticket->assigned_to === (int) $user->id) {
            return false;
        }

        return !$this->isDivisionLead($user, $ticket);
    }

    public function isDivisionLead(User $user, Ticket $ticket): bool
    {
        $teamIds = $this->divisionIds($ticket);
        if (empty($teamIds)) {
            return false;
        }

        return DB::table('team_group_user')
            ->whereIn('team_group_id', $teamIds)
            ->where('user_id', $user->id)
            ->where('role', 'team-lead')
            ->where('is_active', true)
            ->exists();
    }

    /** @return array<int,int> */
    public function divisionIds(Ticket $ticket): array
    {
        return $this->transfers->currentHandlingTeamIds($ticket);
    }

    /**
     * Kunci per divisi selama transaksi berjalan (Postgres), supaya dua
     * pemilihan bersamaan di divisi yang sama membaca beban terbaru.
     */
    private function lockDivision(int $teamId): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('SELECT pg_advisory_xact_lock(?, ?)', [7310, $teamId]);
        }
    }

    private function productOf(Ticket $ticket): ?MasterProduct
    {
        if (!$ticket->inventory_item_id) {
            return null;
        }

        $productId = DB::table('inventory_items')->where('id', $ticket->inventory_item_id)->value('master_product_id');

        return $productId ? MasterProduct::find($productId) : null;
    }
}
