<?php

namespace App\Models;

use Laravel\Sanctum\HasApiTokens;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Spatie\Permission\Traits\HasRoles;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, HasRoles;

    protected $fillable = [
        'name',
        'email',
        'password',
        'organization_id',
        'location_id',
        'master_role_id',

        // Role CEO (fitur 15 fase 2): hanya berlaku untuk viriyastaff
        'is_ceo',

        // ✅ User Article access flags
        'can_create',
        'can_review',
        'can_publish',

        // ✅ Profil kontak (self-service)
        'phone',
        'address_line',
        'city',
        'postal_code',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'can_create' => 'boolean',
        'can_review' => 'boolean',
        'can_publish' => 'boolean',
        'is_ceo' => 'boolean',
        'deactivated_at' => 'datetime',
        'ceo_changed_at' => 'datetime',
    ];

    /** Revisi B9a: Admin yang terakhir mengubah role CEO user ini. */
    public function ceoChanger(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'ceo_changed_by');
    }

    /** Nonaktifkan akun (fitur 17): ikut di payload Admin Users. */
    protected $appends = ['is_active'];

    /**
     * Cari akun dari email tanpa membedakan huruf besar/kecil. Ketikan persis didahulukan;
     * kalau ada akun kembar (hanya beda huruf) dan tidak ada yang persis, hasilnya null.
     */
    public static function findByEmail(string $email): ?self
    {
        $found = static::emailMatches($email)->orderBy('id')->get();

        return $found->firstWhere('email', $email) ?? ($found->count() === 1 ? $found->first() : null);
    }

    public function scopeEmailMatches($query, string $email)
    {
        return $query->whereRaw('lower(email) = ?', [mb_strtolower($email)]);
    }

    public function isActive(): bool
    {
        return $this->deactivated_at === null;
    }

    public function getIsActiveAttribute(): bool
    {
        return $this->isActive();
    }

    /** Hanya akun aktif. */
    public function scopeActive($query)
    {
        return $query->whereNull($query->getModel()->getTable() . '.deactivated_at');
    }

    /**
     * Akun nonaktif tidak pernah dikirimi email (fitur 17). MailChannel
     * melewati notifiable tanpa alamat, jadi ini menjaga semua jalur kirim.
     */
    public function routeNotificationForMail($notification = null): ?string
    {
        return $this->isActive() ? $this->email : null;
    }

    /** CEO (fitur 15): viriyastaff yang melihat dan membalas semua tiket. */
    public function isCeo(): bool
    {
        return (int) $this->master_role_id === 2 && (bool) $this->is_ceo;
    }

    public function masterRole()
    {
        return $this->belongsTo(\App\Models\MasterRole::class, 'master_role_id');
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function teamGroups(): BelongsToMany
    {
        return $this->belongsToMany(\App\Models\TeamGroup::class, 'team_group_user')
            ->withPivot(['role', 'is_active'])
            ->withTimestamps();
    }

    public function engineer()
    {
        return $this->hasOne(\App\Models\Engineer::class);
    }

    public function ticketsCreated()
    {
        return $this->hasMany(\App\Models\Ticket::class, 'created_by');
    }

    public function createdTickets(): HasMany
    {
        return $this->hasMany(Ticket::class, 'created_by');
    }

    public function assignedTickets(): HasMany
    {
        return $this->hasMany(Ticket::class, 'assigned_to');
    }

    public function ticketReplies(): HasMany
    {
        return $this->hasMany(TicketReply::class);
    }
}
