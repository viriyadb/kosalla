<?php

namespace App\Models;

use App\Models\Scopes\ExcludeInternalTickets;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Ticket extends Model
{
    use HasFactory;

    protected $fillable = [
        'organization_id',
        'location_id',
        'team_group_id',
        'assigned_to',
        'inventory_item_id',
        'created_by',
        'ticket_number',
        'subject',
        'category',
        'description_html',
        'priority',
        'status',
        'tagging_word',
        'requested_resolution_date',
        'expected_date',
        'action_number',
        'version',
        'build_no',
        'patch_no',
        'module',
        'error_code',
        'severity',
        'project',
        'project_id',
        'customer',
        'complete_ps',
        'schedule_comment',
        'last_activity_at',
        'resolved_at',
        'closed_at',
        'closed_by',
        'assigned_at',
        'assignment_waiting_since',
        'is_internal',
        'master_product_id',
        'work_minutes',
        'work_date',
        'work_note',
        'work_by',
        'work_at',
    ];

    /**
     * Jam pengerjaan hanya untuk staf, lewat TicketWorkHoursService::payload().
     * Relasi workBy ikut disembunyikan: terserialisasi sebagai "work_by".
     */
    protected $hidden = [
        'work_minutes',
        'work_date',
        'work_note',
        'work_by',
        'work_at',
        'workBy',
    ];

    protected $casts = [
        'is_internal' => 'boolean',
        'requested_resolution_date' => 'date',
        'expected_date' => 'date',
        'complete_ps' => 'boolean',
        'resolved_at' => 'datetime',
        'closed_at' => 'datetime',
        'last_activity_at' => 'datetime',
        'assigned_at' => 'datetime',
        'assignment_waiting_since' => 'datetime',
        'work_minutes' => 'integer',
        'work_date' => 'date',
        'work_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::addGlobalScope(new ExcludeInternalTickets());
    }

    /** Hanya tiket internal (ke tim tujuan internal / RND). */
    public function scopeInternal(Builder $query): Builder
    {
        return $query->withoutGlobalScope(ExcludeInternalTickets::class)->where('is_internal', true);
    }

    /**
     * {ticket} di route tetap menemukan tiket internal; siapa boleh membuka
     * diputuskan TicketAccessService::canView di controller.
     */
    public function resolveRouteBinding($value, $field = null)
    {
        return static::withoutGlobalScope(ExcludeInternalTickets::class)
            ->where($field ?? $this->getRouteKeyName(), $value)
            ->first();
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function closedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'closed_by');
    }

    /** Pengisi terakhir jam pengerjaan. */
    public function workBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'work_by');
    }

    public function teamGroup(): BelongsTo
    {
        return $this->belongsTo(TeamGroup::class, 'team_group_id');
    }

    public function inventoryItem(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'inventory_item_id');
    }

    /** Riwayat tiket (fitur 11), urut kronologis. */
    public function events(): HasMany
    {
        return $this->hasMany(TicketEvent::class)->orderBy('created_at')->orderBy('id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(TicketAttachment::class);
    }

    /**
     * Cabang asal tiket — diturunkan dari lokasi (ticket → location → branch).
     * Tidak ada kolom branch_id di tickets; satu sumber kebenaran = location.
     * Eager-load berantai `with('location.branch')` agar tidak N+1.
     */
    public function getBranchAttribute()
    {
        return $this->location?->branch;
    }
}
