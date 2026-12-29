<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu kejadian di riwayat tiket (fitur 11 fase 2). Append-only: tidak ada
 * updated_at, baris tidak pernah diubah. actor_id null = dilakukan sistem.
 */
class TicketEvent extends Model
{
    public const CREATED = 'created';
    public const DISTRIBUTED = 'distributed';
    public const PIC_AUTO = 'pic_auto';
    public const PIC_WAITING = 'pic_waiting';
    public const PIC_CHANGED = 'pic_changed';
    public const TRANSFERRED = 'transferred';
    public const CLOSED = 'closed';
    public const REOPENED = 'reopened';
    /** Tiket proyek ber-PM masuk antrean Distribusi Tiket (fitur 12). to_user_id = PM. */
    public const PM_QUEUED = 'pm_queued';
    /** Revisi B7: pelapor dipindah ke rekan satu organisasi saat akunnya dinonaktifkan. */
    public const REPORTER_CHANGED = 'reporter_changed';
    /** Jam pengerjaan diisi/diubah dan dihapus; hanya untuk staf. */
    public const WORK_HOURS_SET = 'work_hours_set';
    public const WORK_HOURS_CLEARED = 'work_hours_cleared';

    /** Kejadian yang berarti seseorang MENERIMA tiket (untuk "terakhir dapat tiket"). */
    public const RECEIVING_TYPES = [self::PIC_AUTO, self::PIC_CHANGED];

    /** Kejadian penugasan (sumber info "Penugasan" di detail tiket). */
    public const ASSIGNMENT_TYPES = [self::PIC_AUTO, self::PIC_CHANGED, self::PIC_WAITING, self::PM_QUEUED];

    public $timestamps = false;

    protected $fillable = [
        'ticket_id',
        'type',
        'actor_id',
        'from_user_id',
        'to_user_id',
        'from_team_group_id',
        'to_team_group_id',
        'reason',
        'note',
        'meta',
        'created_at',
    ];

    protected $casts = [
        'meta' => 'array',
        'created_at' => 'datetime',
    ];

    /**
     * Catat satu kejadian. $attrs boleh berisi kolom mana pun di $fillable;
     * created_at default now().
     */
    public static function record(Ticket|int $ticket, string $type, array $attrs = []): self
    {
        return static::create(array_merge([
            'created_at' => now(),
        ], $attrs, [
            'ticket_id' => $ticket instanceof Ticket ? $ticket->id : $ticket,
            'type'      => $type,
        ]));
    }

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }
}
