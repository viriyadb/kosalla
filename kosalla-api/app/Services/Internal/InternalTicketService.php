<?php

namespace App\Services\Internal;

use App\Models\MasterProduct;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\PendingUploadService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Tiket Internal: staf Viriya melaporkan bug produk milik Viriya ke satu
 * tim tujuan (Team Group bertanda is_internal_target, mis. RND). PIC dipilih
 * otomatis di tim tujuan dengan aturan penugasan yang sama.
 */
class InternalTicketService
{
    public function __construct(private TicketAssignmentService $assignment) {}

    /** Tim tujuan aktif, atau null bila Admin belum mengaturnya. */
    public function target(): ?TeamGroup
    {
        return TeamGroup::query()
            ->where('is_internal_target', true)
            ->where('is_active', true)
            ->first(['id', 'name']);
    }

    /**
     * @param array{master_product_id:int,subject:string,description_html:string,priority:string} $data
     *
     * @throws InternalTargetMissing
     * @throws ValidationException
     */
    public function create(User $reporter, array $data): Ticket
    {
        $target = $this->target();
        if (!$target) {
            throw new InternalTargetMissing();
        }

        $productOk = MasterProduct::query()
            ->whereKey((int) $data['master_product_id'])
            ->where('is_internal_product', true)
            ->where('is_active', true)
            ->exists();
        if (!$productOk) {
            throw ValidationException::withMessages([
                'master_product_id' => 'Pilih produk Viriya yang tersedia.',
            ]);
        }

        $ticket = DB::transaction(function () use ($reporter, $data, $target) {
            $ticket = Ticket::create([
                'organization_id'   => $reporter->organization_id,
                'created_by'        => $reporter->id,
                'ticket_number'     => $this->nextNumber(),
                'subject'           => $data['subject'],
                'description_html'  => $data['description_html'],
                'priority'          => $data['priority'] ?? 'normal',
                'status'            => 'open',
                'is_internal'       => true,
                'master_product_id' => (int) $data['master_product_id'],
                'team_group_id'     => $target->id,
                'last_activity_at'  => now(),
            ]);

            // Lampiran sementara milik pelapor → lampiran tiket (sama dengan tiket biasa).
            app(PendingUploadService::class)->attach($reporter, $data['upload_ids'] ?? [], $ticket);

            TicketEvent::record($ticket, TicketEvent::CREATED, ['actor_id' => $reporter->id, 'note' => 'Tiket internal']);
            TicketEvent::record($ticket, TicketEvent::DISTRIBUTED, ['to_team_group_id' => $target->id]);

            return $ticket;
        });

        $this->assignment->autoAssign($ticket, TicketAssignmentService::SOURCE_CREATE);

        return $ticket->fresh();
    }

    /** INT-{YYYYMMDD}-{NNNN}, urut per hari untuk semua tiket internal. */
    private function nextNumber(): string
    {
        $prefix = 'INT-' . now()->format('Ymd') . '-';
        $last = Ticket::internal()
            ->where('ticket_number', 'like', $prefix . '%')
            ->lockForUpdate()
            ->orderByDesc('ticket_number')
            ->value('ticket_number');
        $seq = $last ? ((int) substr($last, -4)) + 1 : 1;

        return $prefix . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
    }
}
