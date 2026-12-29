<?php

namespace App\Jobs;

use App\Models\AiDocument;
use App\Models\AiDocumentEvent;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\AiUsage;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\Contracts\EmbedClient;
use App\Services\Ai\DocumentTooLong;
use App\Services\Ai\TextChunker;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

/**
 * Proses satu versi dokumen AI di antrean `ai` (G4 §4.6): docling → potongan
 * 800/150 di batas Markdown → embedding → pgvector. Potongan versi lama baru dihapus setelah versi
 * ini Siap; gagal tidak menyentuh versi aktif. Job usang (dokumen dihapus atau
 * sudah diganti versi lain) berhenti tanpa menulis apa pun.
 */
class ProcessAiDocument implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public const ERROR_TOO_MANY_PAGES = 'Dokumen lebih dari 500 halaman. Pecah dokumen menjadi beberapa file lalu unggah lagi.';
    public const ERROR_UNREADABLE = 'Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang.';
    public const ERROR_NO_TEXT = 'Tidak ada teks yang bisa dibaca dari dokumen ini.';

    public const ERROR_INTERRUPTED = 'Dokumen tidak selesai diproses. Coba Ulangi; bila dokumennya besar, pecah menjadi beberapa file.';

    private const EMBED_BATCH = 32;

    public int $tries = 1;

    /**
     * Detik. Bawaan worker 60 detik, padahal pembaca dokumen diberi waktu sampai
     * `ai.docling_timeout` (900), bisa dua kali bila lapisan teksnya rusak dan dokumen
     * dibaca ulang dengan OCR paksa, lalu masih ada embedding ratusan potongan.
     */
    public int $timeout = 2100;

    public function __construct(public int $documentId, public int $version)
    {
        $this->onQueue('ai');
    }

    public function handle(DocumentReader $reader, EmbedClient $embedder): void
    {
        $doc = $this->current();
        if ($doc === null) {
            return;
        }

        try {
            $pages = $reader->read(Storage::disk(AiDocumentStore::DISK)->path($doc->path), $doc->original_name);

            $lastPage = $pages === [] ? 0 : max(array_column($pages, 'page'));
            if ($lastPage > AiDocument::MAX_PAGES) {
                $this->fail($doc, self::ERROR_TOO_MANY_PAGES);

                return;
            }

            $chunks = TextChunker::chunk($pages);
            if ($chunks === []) {
                $this->fail($doc, self::ERROR_NO_TEXT);

                return;
            }

            $vectors = [];
            foreach (array_chunk($chunks, self::EMBED_BATCH) as $batch) {
                $result = $embedder->embed(array_column($batch, 'content'));
                if (count($result) !== count($batch)) {
                    throw new RuntimeException('Jumlah embedding tidak sama dengan jumlah potongan.');
                }
                array_push($vectors, ...$result);
            }
        } catch (DocumentTooLong) {
            $this->fail($doc, self::ERROR_TOO_MANY_PAGES);

            return;
        } catch (Throwable $e) {
            Log::warning('Dokumen AI gagal diproses', ['document_id' => $this->documentId, 'version' => $this->version, 'error' => $e->getMessage()]);
            $this->fail($doc, self::ERROR_UNREADABLE);

            return;
        }

        try {
            $saved = $this->save($chunks, $vectors, $lastPage);
        } catch (Throwable $e) {
            // Mis. dimensi embedding server ≠ AI_EMBED_DIM: tandai gagal, jangan macet "Diproses".
            Log::warning('Potongan dokumen AI gagal disimpan', ['document_id' => $this->documentId, 'version' => $this->version, 'error' => $e->getMessage()]);
            $this->fail($doc, self::ERROR_UNREADABLE);

            return;
        }

        if ($saved === null) {
            return;
        }

        $disk = Storage::disk(AiDocumentStore::DISK);
        foreach ($disk->directories("ai-documents/{$saved->id}") as $dir) {
            if ($dir !== "ai-documents/{$saved->id}/v{$this->version}") {
                $disk->deleteDirectory($dir);
            }
        }

        app(AiUsage::class)->record($saved->organization_id, 'document');
    }

    /**
     * Dipanggil worker bila job melewati batas waktu atau prosesnya terhenti: tanpa ini
     * dokumen macet "Diproses" selamanya dan tombol Ulangi tidak pernah muncul.
     */
    public function failed(?Throwable $e): void
    {
        Log::warning('Job dokumen AI terhenti', ['document_id' => $this->documentId, 'version' => $this->version, 'error' => $e?->getMessage()]);

        DB::transaction(function () {
            $doc = $this->current(lock: true);
            if ($doc === null || $doc->status !== 'processing') {
                return;
            }
            $doc->update(['status' => 'failed', 'error' => self::ERROR_INTERRUPTED]);
            AiDocumentEvent::log($doc, 'failed', null, $this->version);
        });
    }

    /** Simpan potongan versi ini, buang versi lain, tandai Siap. Null bila job sudah usang. */
    private function save(array $chunks, array $vectors, int $lastPage): ?AiDocument
    {
        return DB::transaction(function () use ($chunks, $vectors, $lastPage) {
            $doc = $this->current(lock: true);
            if ($doc === null) {
                return null;
            }

            $model = (string) config('ai.embed_model') ?: null;
            foreach ($chunks as $i => $chunk) {
                DB::insert(
                    'insert into ai_document_chunks (ai_document_id, version, page, chunk_index, content, embedding, embedding_model) values (?, ?, ?, ?, ?, ?::vector, ?)',
                    [$doc->id, $this->version, $chunk['page'], $chunk['index'], $chunk['content'], self::vectorLiteral($vectors[$i]), $model]
                );
            }
            DB::table('ai_document_chunks')->where('ai_document_id', $doc->id)->where('version', '!=', $this->version)->delete();
            $doc->update(['active_version' => $this->version, 'status' => 'ready', 'pages' => $lastPage, 'error' => null]);
            AiDocumentEvent::log($doc, 'ready', null, $this->version);

            return $doc;
        });
    }

    /** @param list<float> $vector */
    public static function vectorLiteral(array $vector): string
    {
        return '[' . implode(',', array_map(fn ($v) => (string) (float) $v, $vector)) . ']';
    }

    /** Dokumen bila masih ada dan versinya masih versi job ini; selain itu null. */
    private function current(bool $lock = false): ?AiDocument
    {
        $doc = AiDocument::query()->when($lock, fn ($q) => $q->lockForUpdate())->find($this->documentId);

        return $doc !== null && $doc->version === $this->version ? $doc : null;
    }

    private function fail(AiDocument $doc, string $message): void
    {
        DB::transaction(function () use ($message) {
            $doc = $this->current(lock: true);
            if ($doc === null) {
                return;
            }
            $doc->update(['status' => 'failed', 'error' => $message]);
            AiDocumentEvent::log($doc, 'failed', null, $this->version);
        });
    }
}
