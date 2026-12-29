<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TicketAttachment extends Model
{
    use HasFactory;

    /**
     * Revisi R3: lampiran disimpan privat (storage/app/private), hanya bisa
     * diunduh lewat API setelah login. File lama masih bisa ada di disk public
     * sampai `php artisan attachments:make-private` dijalankan.
     */
    public const DISK = 'local';
    public const LEGACY_DISK = 'public';

    /** Disk tempat file berada (privat dulu, lalu public lama); null = tidak ada di keduanya. */
    public static function diskFor(string $path): ?string
    {
        foreach ([self::DISK, self::LEGACY_DISK] as $disk) {
            if (\Illuminate\Support\Facades\Storage::disk($disk)->exists($path)) {
                return $disk;
            }
        }

        return null;
    }

    protected $fillable = [
        'ticket_id',
        'ticket_comment_id',
        'uploaded_by',
        'original_name',
        'path',
        'mime_type',
        'size',
    ];

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function comment(): BelongsTo
    {
        return $this->belongsTo(TicketComment::class, 'ticket_comment_id');
    }
}
