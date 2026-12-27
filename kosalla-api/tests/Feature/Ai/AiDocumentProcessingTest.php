<?php

namespace Tests\Feature\Ai;

use App\Jobs\ProcessAiDocument;
use App\Models\AiDocument;
use App\Models\AiDocumentChunk;
use App\Models\AiUsageDaily;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\DocumentTooLong;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\Fake\FakeEmbedClient;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Tests\Feature\ApiTestCase;

/** G4 tahap 2 Task 4: unggah → antrean docling → potongan → pgvector; versi, ulangi, hapus. */
class AiDocumentProcessingTest extends ApiTestCase
{
    private AiDocumentStore $store;
    private FakeDocumentReader $reader;
    private FakeEmbedClient $embed;
    private User $admin;
    private MasterProduct $product;
    private Organization $org;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->store = app(AiDocumentStore::class);
        $this->reader = app(FakeDocumentReader::class);
        $this->embed = app(FakeEmbedClient::class);
        $this->reader->fail = false;
        $this->embed->fail = false;
        $this->reader->pages = [['page' => 1, 'text' => 'Halaman satu.'], ['page' => 2, 'text' => 'Halaman dua.']];
        $this->admin = $this->userWithRole('superadmin');
        $this->product = MasterProduct::factory()->create();
        $this->org = Organization::factory()->create();
    }

    private function upload(string $name = 'Panduan Router.pdf'): AiDocument
    {
        return $this->store->create(
            UploadedFile::fake()->create($name, 100, 'application/pdf'),
            $this->product->id, $this->org->id, 'staff', $this->admin,
        )->fresh();
    }

    private function chunkVersions(AiDocument $doc): array
    {
        return AiDocumentChunk::where('ai_document_id', $doc->id)->distinct()->orderBy('version')->pluck('version')->all();
    }

    public function test_create_stores_private_file_and_processes_to_ready(): void
    {
        $doc = $this->upload();

        $this->assertSame('ready', $doc->status);
        $this->assertSame(2, $doc->pages);
        $this->assertSame(1, $doc->active_version);
        $this->assertSame("ai-documents/{$doc->id}/v1/panduan-router.pdf", $doc->path);
        Storage::disk('local')->assertExists($doc->path);
        $this->assertSame(2, $doc->chunks()->count());
        $this->assertSame(['upload', 'ready'], $doc->events()->orderBy('id')->pluck('action')->all());
        $this->assertSame($this->admin->id, $doc->events()->where('action', 'upload')->value('user_id'));
        $this->assertSame(1, AiUsageDaily::where('organization_id', $this->org->id)->where('feature', 'document')->value('count'));
    }

    public function test_more_than_500_pages_fails_with_split_message(): void
    {
        $this->reader->pages = [['page' => 1, 'text' => 'Awal.'], ['page' => 501, 'text' => 'Akhir.']];

        $doc = $this->upload();

        $this->assertSame('failed', $doc->status);
        $this->assertSame('Dokumen lebih dari 500 halaman. Pecah dokumen menjadi beberapa file lalu unggah lagi.', $doc->error);
        $this->assertSame(0, $doc->chunks()->count());
    }

    public function test_pembaca_melaporkan_dokumen_terlalu_panjang_memberi_pesan_pecah_dokumen(): void
    {
        $this->app->instance(DocumentReader::class, new class implements DocumentReader
        {
            public function read(string $absolutePath, string $originalName): array
            {
                throw new DocumentTooLong();
            }
        });

        $doc = $this->upload();

        $this->assertSame('failed', $doc->status);
        $this->assertSame(ProcessAiDocument::ERROR_TOO_MANY_PAGES, $doc->error);
        $this->assertSame(0, $doc->chunks()->count());
    }

    public function test_reader_failure_marks_failed_and_retry_succeeds(): void
    {
        $this->reader->fail = true;
        $doc = $this->upload();

        $this->assertSame('failed', $doc->status);
        $this->assertSame('Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang.', $doc->error);
        $this->assertSame('failed', $doc->events()->latest('id')->value('action'));

        $this->reader->fail = false;
        $doc = $this->store->retry($doc, $this->admin)->fresh();

        $this->assertSame('ready', $doc->status);
        $this->assertNull($doc->error);
        $this->assertTrue($doc->events()->where('action', 'retry')->where('user_id', $this->admin->id)->exists());
    }

    public function test_retry_rejected_when_not_failed(): void
    {
        $doc = $this->upload();

        $this->expectException(ValidationException::class);
        $this->store->retry($doc, $this->admin);
    }

    public function test_replace_keeps_old_chunks_until_new_ready(): void
    {
        $doc = $this->upload();
        $oldPath = $doc->path;

        $this->embed->fail = true;
        $doc = $this->store->replace($doc, UploadedFile::fake()->create('Panduan v2.pdf', 100, 'application/pdf'), $this->admin)->fresh();

        $this->assertSame('failed', $doc->status);
        $this->assertSame(2, $doc->version);
        $this->assertSame(1, $doc->active_version);
        $this->assertSame([1], $this->chunkVersions($doc));
        $this->assertTrue($doc->events()->where('action', 'new_version')->where('version', 2)->exists());

        $this->embed->fail = false;
        $doc = $this->store->retry($doc, $this->admin)->fresh();

        $this->assertSame('ready', $doc->status);
        $this->assertSame(2, $doc->active_version);
        $this->assertSame('Panduan v2.pdf', $doc->original_name);
        $this->assertSame([2], $this->chunkVersions($doc));
        Storage::disk('local')->assertMissing($oldPath);
        Storage::disk('local')->assertExists($doc->path);
    }

    public function test_stale_job_for_old_version_does_nothing(): void
    {
        $doc = $this->upload();
        $doc->update(['version' => 2, 'status' => 'processing']);
        $doc->chunks()->delete();

        (new ProcessAiDocument($doc->id, 1))->handle($this->reader, $this->embed);

        $this->assertSame(0, $doc->chunks()->count());
        $this->assertSame('processing', $doc->fresh()->status);
    }

    public function test_delete_removes_chunks_files_and_stops_pending_job(): void
    {
        $doc = $this->upload();

        $this->store->delete($doc, $this->admin);
        (new ProcessAiDocument($doc->id, 1))->handle($this->reader, $this->embed);

        $this->assertSame(0, AiDocumentChunk::where('ai_document_id', $doc->id)->count());
        Storage::disk('local')->assertMissing($doc->path);
        $trashed = AiDocument::withTrashed()->find($doc->id);
        $this->assertTrue($trashed->trashed());
        $this->assertTrue($trashed->events()->where('action', 'delete')->where('user_id', $this->admin->id)->exists());
    }

    public function test_storage_error_marks_failed_instead_of_stuck_processing(): void
    {
        // Server embedding memberi dimensi lain dari kolom vector(AI_EMBED_DIM).
        config(['ai.embed_dim' => 8]);

        $doc = $this->upload();

        $this->assertSame('failed', $doc->status);
        $this->assertSame('Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang.', $doc->error);
        $this->assertSame(0, $doc->chunks()->count());
    }

    public function test_batas_waktu_job_lebih_panjang_dari_batas_waktu_pembaca_dokumen(): void
    {
        // Bawaan worker 60 detik; dokumen ratusan halaman butuh bermenit-menit di pembaca dokumen.
        // Dua kali: dokumen yang lapisan teksnya rusak dibaca ulang dengan OCR paksa.
        $this->assertGreaterThan(2 * (int) config('ai.docling_timeout'), (new ProcessAiDocument(1, 1))->timeout);
    }

    public function test_potongan_mencatat_model_embedding_yang_membuatnya(): void
    {
        config(['ai.embed_model' => 'model-embed-uji']);

        $doc = $this->upload();

        $this->assertSame(['model-embed-uji'], $doc->chunks()->distinct()->pluck('embedding_model')->all());
    }

    public function test_job_yang_dihentikan_worker_menandai_gagal_bukan_macet_diproses(): void
    {
        Queue::fake();
        $doc = $this->upload();
        $this->assertSame('processing', $doc->status);

        // Worker memanggil failed() saat job melewati batas waktu atau prosesnya terhenti.
        (new ProcessAiDocument($doc->id, $doc->version))->failed(new RuntimeException('ProcessAiDocument has timed out.'));

        $doc->refresh();
        $this->assertSame('failed', $doc->status);
        $this->assertSame('Dokumen tidak selesai diproses. Coba Ulangi; bila dokumennya besar, pecah menjadi beberapa file.', $doc->error);
        $this->assertSame('failed', $doc->events()->latest('id')->value('action'));
        $this->assertSame(0, $doc->chunks()->count());
    }

    public function test_failed_tidak_menimpa_dokumen_yang_sudah_siap_atau_versi_lain(): void
    {
        $doc = $this->upload();
        $this->assertSame('ready', $doc->status);

        (new ProcessAiDocument($doc->id, $doc->version))->failed(new RuntimeException('telat'));
        (new ProcessAiDocument($doc->id, $doc->version + 1))->failed(new RuntimeException('versi lain'));

        $this->assertSame('ready', $doc->fresh()->status);
        $this->assertNull($doc->fresh()->error);
    }

    public function test_empty_text_fails_with_no_text_message(): void
    {
        $this->reader->pages = [];

        $doc = $this->upload();

        $this->assertSame('failed', $doc->status);
        $this->assertSame('Tidak ada teks yang bisa dibaca dari dokumen ini.', $doc->error);
    }
}
