<?php

namespace App\Services\Assignment;

use App\Models\MasterProduct;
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

        TicketEvent::record($ticket, TicketEvent::CREATED, [
            'actor_id' => $creator->id,
            'note'     => implode(' · ', array_filter([
                $product ? "Produk {$product->name}" : null,
                $ticket->priority ? "prioritas {$ticket->priority}" : null,
            ])) ?: null,
        ]);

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
            'note'             => $product ? "Dari produk {$product->name}" : null,
        ]);

        return $this->autoAssign($ticket, self::SOURCE_CREATE);
    }

    /**
     * Pilih PIC otomatis di divisi tiket (ticket.team_group_id) dan simpan.
     * Ada kandidat → pic_auto. Tidak ada → tiket menunggu (pic_waiting), kecuali
     * $recordWaiting=false (dipakai sweep agar riwayat tidak penuh "menunggu").
     */
    public function autoAssign(Ticket $ticket, string $source, bool $recordWaiting = true): PicPickResult
    {
        $teamId = (int) $ticket->team_group_id;

        return DB::transaction(function () use ($ticket, $teamId, $source, $recordWaiting) {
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

    /**
     * Team Lead aktif divisi tiket. Tiket lama tanpa team_group_id memakai
     * tim penanganan turunan (TicketTransferService::currentHandlingTeamIds).
     */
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
