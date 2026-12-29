<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PendingUpload;
use App\Services\PendingUploadService;
use Illuminate\Http\Request;

/**
 * Unggah lampiran sementara (fitur 8 Persentase upload).
 * File diunggah begitu dipilih di browser, lalu ditautkan saat Kirim lewat
 * `upload_ids[]` di POST portal/tickets atau POST tickets/{ticket}/comments.
 */
class PendingUploadController extends Controller
{
    // Sama dengan TicketAttachmentController::store dan cek browser.
    private const MAX_FILE_SIZE_KB = 10240; // 10MB
    private const MIMES = 'pdf,png,jpg,jpeg,doc,docx,xls,xlsx,txt,zip';

    public function __construct(private PendingUploadService $service)
    {
    }

    /** POST /api/uploads */
    public function store(Request $request)
    {
        $request->validate([
            'file' => ['required', 'file', 'max:' . self::MAX_FILE_SIZE_KB, 'mimes:' . self::MIMES],
        ], [
            // Ditolak PHP sebelum Laravel (upload_max_filesize / post_max_size server < 10 MB).
            'file.uploaded' => 'File gagal diunggah karena melebihi batas ukuran di server. Hubungi admin Viriya.',
            'file.max'      => 'Ukuran file maksimal 10 MB.',
            'file.mimes'    => 'Jenis file tidak diizinkan.',
        ]);

        // Lebih dari PendingUploadService::MAX_PENDING_PER_USER: yang tertua dibuang.
        $upload = $this->service->store($request->user(), $request->file('file'));

        return response()->json([
            'upload' => [
                'id' => $upload->id,
                'original_name' => $upload->original_name,
                'size' => (int) $upload->size,
                'mime_type' => $upload->mime_type,
            ],
        ], 201);
    }

    /** DELETE /api/uploads/{id} — hanya pemilik; selain itu 404. */
    public function destroy(Request $request, int $id)
    {
        $upload = PendingUpload::where('id', $id)
            ->where('user_id', $request->user()->id)
            ->first();

        if (!$upload) {
            return response()->json(['message' => 'Lampiran tidak ditemukan.'], 404);
        }

        $this->service->delete($upload);

        return response()->noContent();
    }
}
