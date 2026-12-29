<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Hitungan pemakaian AI per hari × organisasi × fitur (G4 §3.5). */
class AiUsageDaily extends Model
{
    protected $table = 'ai_usage_daily';

    protected $fillable = ['date', 'organization_id', 'feature', 'count', 'unanswered'];

    protected $casts = ['date' => 'date', 'count' => 'integer', 'unanswered' => 'integer'];
}
