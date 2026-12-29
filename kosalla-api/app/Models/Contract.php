<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Contract extends Model
{
    use HasFactory;

    protected $fillable = [
        'organization_id',
        'contract_number',
        'start_date',
        'end_date',
        'status',
        'reminder_days_before_end',
        'notes',
        // Pengingat kontrak (fitur 20)
        'followup_status',
        'followup_note',
        'followup_at',
        'followup_by',
    ];

    protected $casts = [
        'start_date' => 'date',
        'end_date' => 'date',
        'followup_at' => 'datetime',
    ];

    public function followupBy()
    {
        return $this->belongsTo(User::class, 'followup_by');
    }

    public function organization()
    {
        return $this->belongsTo(Organization::class);
    }
}
