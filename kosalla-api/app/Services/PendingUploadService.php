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
    /**
     * Batas lampiran sementara per user. Lebih dari ini, yang TERTUA dibuang
     * (baris + file) supaya unggahan baru tetap diterima: lampiran yang
     * ditinggal (refresh, tutup tab) tidak bisa mengunci user. 20 = ruang untuk
     * beberapa tab/form sekaligus (maks 5 file per form), maks +-200 MB per user.
     */
    public const MAX_PENDING_PER_USER = 20;

    /** Panjang kolom pending_uploads.original_name / ticket_attachments.original_name. */
    public const MAX_NAME_LENGTH = 255;

    public const NOT_FOUND_MESSAGE = 'Lampiran tidak ditemukan atau sudah kedaluwarsa. Unggah ulang file itu.';

    public function store(User $user, UploadedFile $file): PendingUpload
    {
        $path = $file->store("pending-uploads/{$user->id}", PendingUpload::DISK);

        try {
            $upload = PendingUpload::create([
                'user_id' => $user->id,
                'original_name' => self::limitName($file->getClientOriginalName()),
                'path' => $path,
                'mime_type' => $file->getClientMimeType(),
                'size' => $file->getSize(),
            ]);
        } catch (\Throwable $e) {
            // Jangan tinggalkan file yatim kalau baris gagal disimpan.
            Storage::disk(PendingUpload::DISK)->delete($path);
            throw $e;
        }

        $this->evictOverflow($user);

        return $upload;
    }

    /**
     * Potong nama file asli ke MAX_NAME_LENGTH karakter, ekstensi dipertahankan.
     */
    public static function limitName(string $name): string
    {
        if (mb_strlen($name) <= self::MAX_NAME_LENGTH) {
            return $name;
        }

        $ext = pathinfo($name, PATHINFO_EXTENSION);
        if ($ext === '' || mb_strlen($ext) > 20) {
            return mb_substr($name, 0, self::MAX_NAME_LENGTH);
        }

        $base = mb_substr($name, 0, mb_strlen($name) - mb_strlen($ext) - 1);

        return mb_substr($base, 0, self::MAX_NAME_LENGTH - mb_strlen($ext) - 1) . '.' . $ext;
    }

    /**
     * Buang lampiran sementara tertua milik $user yang melebihi batas.
     * Baris yang sedang dikunci proses Kirim (attach) dilewati.
     */
    private function evictOverflow(User $user): void
    {
        $ids = PendingUpload::where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->skip(self::MAX_PENDING_PER_USER)
            ->take(PHP_INT_MAX)
            ->pluck('id');

        foreach ($ids as $id) {
            $this->deleteById((int) $id, skipLocked: true);
        }
    }

    public function delete(PendingUpload $upload): void
    {
        $this->deleteById((int) $upload->id);
    }

    /**
     * Hapus baris di bawah kunci baris, file dihapus setelah commit. Kalau baris
     * sedang ditautkan (attach memegang kunci), tunggu sampai selesai lalu
     * tidak melakukan apa-apa karena barisnya sudah hilang; dengan $skipLocked,
     * baris yang terkunci langsung dilewati.
     */
    private function deleteById(int $id, bool $skipLocked = false): bool
    {
        $path = DB::transaction(function () use ($id, $skipLocked) {
            $query = PendingUpload::whereKey($id);
            $row = ($skipLocked ? $query->lock('for update skip locked') : $query->lockForUpdate())->first();
            if (!$row) {
                return null;
            }
            $row->delete();

            return $row->path;
        });

        if ($path === null) {
            return false;
        }

        Storage::disk(PendingUpload::DISK)->delete($path);

        return true;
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
            $found = $uploads->pluck('id')->map(fn ($id) => (int) $id)->all();
            throw self::notFound(array_values(array_diff($ids, $found)));
        }

        $dir = $comment
            ? "tickets/{$ticket->id}/comments/{$comment->id}"
            : "tickets/{$ticket->id}/attachments";

        $local = Storage::disk(PendingUpload::DISK);
        // Revisi R3: lampiran tiket disimpan privat.
        $public = Storage::disk(TicketAttachment::DISK);

        $copied = [];
        $rows = [];

        try {
            foreach ($uploads as $upload) {
                $target = $dir . '/' . basename($upload->path);

                $stream = $local->readStream($upload->path);
                if (!is_resource($stream)) {
                    throw self::notFound([(int) $upload->id]);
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

    /**
     * 422 standar validasi (errors.upload_ids) ditambah `missing_upload_ids`:
     * id yang tidak ada/kedaluwarsa, supaya browser menandai file itu gagal
     * dan bisa diunggah ulang lewat "Coba lagi".
     *
     * @param  int[]  $missing
     */
    private static function notFound(array $missing): ValidationException
    {
        $e = ValidationException::withMessages(['upload_ids' => [self::NOT_FOUND_MESSAGE]]);
        $e->response = response()->json([
            'message' => self::NOT_FOUND_MESSAGE,
            'errors' => ['upload_ids' => [self::NOT_FOUND_MESSAGE]],
            'missing_upload_ids' => array_values($missing),
        ], 422);

        return $e;
    }
}
