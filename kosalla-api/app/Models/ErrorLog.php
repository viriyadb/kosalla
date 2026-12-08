<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Satu error server/database untuk halaman Admin → Log Error. Disimpan 30 hari. */
class ErrorLog extends Model
{
    public const RETENTION_DAYS = 30;
    public const KINDS = ['server', 'database'];

    public const UPDATED_AT = null;

    protected $fillable = [
        'ref', 'kind', 'class', 'message', 'location', 'page', 'user_id', 'user_label', 'fields', 'trace', 'created_at',
    ];

    protected $casts = [
        'fields'     => 'array',
        'created_at' => 'datetime',
    ];
}
