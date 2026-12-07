<?php

namespace App\Services;

use App\Models\PendingUpload;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/**
 * Lampiran sementara (fitur 8 Persentase upload).
 */
class PendingUploadService
{
    public const MAX_PENDING_PER_USER = 10;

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
}
