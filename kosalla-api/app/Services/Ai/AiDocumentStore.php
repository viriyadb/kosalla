<?php

namespace App\Services\Ai;

use App\Jobs\ProcessAiDocument;
use App\Models\AiDocument;
use App\Models\AiDocumentEvent;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Unggah / ganti versi / ulangi / hapus dokumen sumber AI (G4 §4.6).
 * File di disk privat `local`: ai-documents/{id}/v{versi}/{nama-aman}.
 * Pemrosesan (docling → potongan → embedding) di job ProcessAiDocument.
 */
class AiDocumentStore
{
    public const DISK = 'local';

    public function create(UploadedFile $file, int $productId, ?int $organizationId, string $audience, User $by): AiDocument
    {
        $doc = DB::transaction(function () use ($file, $productId, $organizationId, $audience, $by) {
            $doc = AiDocument::create([
                'master_product_id' => $productId,
                'organization_id' => $organizationId,
                'audience' => $audience,
                'original_name' => $file->getClientOriginalName(),
                'mime' => (string) $file->getMimeType(),
                'size' => (int) $file->getSize(),
                'path' => '',
                'uploaded_by' => $by->id,
            ]);
            $doc->update(['path' => $this->storeFile($doc, 1, $file)]);
            AiDocumentEvent::log($doc, 'upload', $by->id, 1);

            return $doc;
        });

        ProcessAiDocument::dispatch($doc->id, 1)->afterCommit();

        return $doc;
    }

    /** Versi baru menggantikan versi lama; versi lama tetap dipakai AI sampai versi baru Siap. */
    public function replace(AiDocument $doc, UploadedFile $file, User $by): AiDocument
    {
        $version = $doc->version + 1;

        DB::transaction(function () use ($doc, $file, $by, $version) {
            $doc->update([
                'version' => $version,
                'original_name' => $file->getClientOriginalName(),
                'mime' => (string) $file->getMimeType(),
                'size' => (int) $file->getSize(),
                'path' => $this->storeFile($doc, $version, $file),
                'status' => 'processing',
                'error' => null,
                'uploaded_by' => $by->id,
            ]);
            AiDocumentEvent::log($doc, 'new_version', $by->id, $version);
        });

        ProcessAiDocument::dispatch($doc->id, $version)->afterCommit();

        return $doc;
    }

    public function retry(AiDocument $doc, User $by): AiDocument
    {
        if ($doc->status !== 'failed') {
            throw ValidationException::withMessages(['document' => 'Dokumen tidak dalam status gagal.']);
        }

        DB::transaction(function () use ($doc, $by) {
            $doc->update(['status' => 'processing', 'error' => null]);
            AiDocumentEvent::log($doc, 'retry', $by->id, $doc->version);
        });

        ProcessAiDocument::dispatch($doc->id, $doc->version)->afterCommit();

        return $doc;
    }

    public function delete(AiDocument $doc, User $by): void
    {
        DB::transaction(function () use ($doc, $by) {
            AiDocumentEvent::log($doc, 'delete', $by->id, $doc->version);
            $doc->chunks()->delete();
            $doc->delete();
        });

        Storage::disk(self::DISK)->deleteDirectory("ai-documents/{$doc->id}");
    }

    private function storeFile(AiDocument $doc, int $version, UploadedFile $file): string
    {
        $base = Str::slug(pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME)) ?: 'dokumen';
        $ext = strtolower($file->getClientOriginalExtension());
        $name = $ext !== '' ? "{$base}.{$ext}" : $base;

        return $file->storeAs("ai-documents/{$doc->id}/v{$version}", $name, self::DISK);
    }
}
