<?php

namespace App\Services;

use App\Models\PendingUpload;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Lampiran sementara (fitur 8 Persentase upload).
 */
class PendingUploadService
{
    public const MAX_PENDING_PER_USER = 10;

    public const NOT_FOUND_MESSAGE = 'Lampiran tidak ditemukan atau sudah kedaluwarsa. Unggah ulang file itu.';

    public function countFor(User $user): int
    {
        return PendingUpload::where('user_id', $user->id)->count();
    }

    public function store(User $user, UploadedFile $file): PendingUpload
    {
        $path = $file->store("pending-uploads/{$user->id}", PendingUpload::DISK);

        return PendingUpload::create([
            'user_id' => $user->id,
            'original_name' => $file->getClientOriginalName(),
            'path' => $path,
            'mime_type' => $file->getClientMimeType(),
            'size' => $file->getSize(),
        ]);
    }

    public function delete(PendingUpload $upload): void
    {
        Storage::disk(PendingUpload::DISK)->delete($upload->path);
        $upload->delete();
    }

    /**
     * Tautkan lampiran sementara milik $user ke tiket (lampiran tiket) atau ke
     * balasan $comment. WAJIB dipanggil di dalam DB::transaction pemanggil, setelah
     * guard akses tiket. Semua atau tidak sama sekali: id yang bukan milik user,
     * sudah dipakai, atau tidak ada membuat ValidationException (422) dan
     * transaksi pemanggil batal.
     *
     * File disalin ke disk public (path sama seperti lampiran biasa); file
     * sementara dihapus setelah commit.
     *
     * @param  array<int|string>  $ids
     * @return TicketAttachment[]
     */
    public function attach(User $user, array $ids, Ticket $ticket, ?TicketComment $comment = null): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if ($ids === []) {
            return [];
        }

        // Kunci baris supaya satu lampiran tidak tertaut dua kali (Kirim ganda).
        $uploads = PendingUpload::query()
            ->whereIn('id', $ids)
            ->where('user_id', $user->id)
            ->lockForUpdate()
            ->get()
            ->sortBy(fn (PendingUpload $u) => array_search((int) $u->id, $ids, true))
            ->values();

        if ($uploads->count() !== count($ids)) {
            throw ValidationException::withMessages(['upload_ids' => [self::NOT_FOUND_MESSAGE]]);
        }

        $dir = $comment
            ? "tickets/{$ticket->id}/comments/{$comment->id}"
            : "tickets/{$ticket->id}/attachments";

        $local = Storage::disk(PendingUpload::DISK);
        $public = Storage::disk('public');

        $copied = [];
        $rows = [];

        try {
            foreach ($uploads as $upload) {
                $target = $dir . '/' . basename($upload->path);

                $stream = $local->readStream($upload->path);
                if (!is_resource($stream)) {
                    throw ValidationException::withMessages(['upload_ids' => [self::NOT_FOUND_MESSAGE]]);
                }
                $ok = $public->writeStream($target, $stream);
                if (is_resource($stream)) {
                    fclose($stream);
                }
                if (!$ok) {
                    throw new \RuntimeException("Gagal memindahkan lampiran sementara {$upload->id}.");
                }
                $copied[] = $target;

                $rows[] = TicketAttachment::create([
                    'ticket_id' => $ticket->id,
                    'ticket_comment_id' => $comment?->id,
                    'uploaded_by' => $user->id,
                    'original_name' => $upload->original_name,
                    'path' => $target,
                    'mime_type' => $upload->mime_type,
                    'size' => $upload->size,
                ]);

                $upload->delete();
            }
        } catch (\Throwable $e) {
            foreach ($copied as $path) {
                $public->delete($path);
            }
            throw $e;
        }

        $tempPaths = $uploads->pluck('path')->all();
        DB::afterCommit(fn () => $local->delete($tempPaths));

        return $rows;
    }
}
