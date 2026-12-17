<?php

namespace Tests\Feature\Ai;

use App\Models\AiDocument;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use App\Services\Ai\AiDocumentSearch;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\Fake\FakeEmbedClient;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/** G4 tahap 2 Task 5: pencarian konteks dokumen + filter audiens/organisasi/produk. */
class AiDocumentSearchTest extends ApiTestCase
{
    private AiDocumentSearch $search;
    private AiDocumentStore $store;
    private FakeDocumentReader $reader;
    private User $admin;
    private MasterProduct $product;
    private Organization $orgA;
    private Organization $orgB;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['ai.min_similarity' => -1, 'ai.top_k' => 5]);
        $this->search = app(AiDocumentSearch::class);
        $this->store = app(AiDocumentStore::class);
        $this->reader = app(FakeDocumentReader::class);
        $this->reader->fail = false;
        app(FakeEmbedClient::class)->fail = false;
        $this->admin = $this->userWithRole('superadmin');
        $this->product = MasterProduct::factory()->create();
        $this->orgA = Organization::factory()->create();
        $this->orgB = Organization::factory()->create();
    }

    private function doc(string $text, ?Organization $org = null, string $audience = 'customer', ?MasterProduct $product = null, string $name = 'dok.pdf'): AiDocument
    {
        $this->reader->pages = [['page' => 4, 'text' => $text]];

        return $this->store->create(
            UploadedFile::fake()->create($name, 10, 'application/pdf'),
            ($product ?? $this->product)->id, $org?->id, $audience, $this->admin,
        )->fresh();
    }

    private function ids(array $results): array
    {
        return array_values(array_unique(array_column($results, 'document_id')));
    }

    public function test_customer_audience_never_gets_staff_documents(): void
    {
        $text = 'IP router kantor 10.0.0.1 dan topologi jaringan internal.';
        $staffDoc = $this->doc($text, null, 'staff');

        $this->assertSame([], $this->search->search($text, $this->orgA->id, [$this->product->id], 'customer'));
        $this->assertSame([$staffDoc->id], $this->ids($this->search->search($text, $this->orgA->id, [$this->product->id], 'staff')));
    }

    public function test_org_specific_document_not_visible_to_other_org(): void
    {
        $docA = $this->doc('Konfigurasi khusus organisasi A.', $this->orgA);

        $this->assertSame([], $this->search->search('konfigurasi', $this->orgB->id, [$this->product->id], 'customer'));
        $this->assertSame([$docA->id], $this->ids($this->search->search('konfigurasi', $this->orgA->id, [$this->product->id], 'customer')));
    }

    public function test_product_document_visible_to_any_org_using_product(): void
    {
        $doc = $this->doc('Panduan umum produk.');

        $this->assertSame([$doc->id], $this->ids($this->search->search('panduan', $this->orgB->id, [$this->product->id], 'customer')));
        $other = MasterProduct::factory()->create();
        $this->assertSame([], $this->search->search('panduan', $this->orgB->id, [$other->id], 'customer'));
    }

    public function test_ticket_without_product_uses_only_org_documents(): void
    {
        $this->doc('Panduan umum produk.');
        $orgDoc = $this->doc('Catatan khusus organisasi A.', $this->orgA);

        $this->assertSame([$orgDoc->id], $this->ids($this->search->search('catatan', $this->orgA->id, [], 'staff')));
    }

    public function test_only_active_version_chunks_are_used(): void
    {
        $doc = $this->doc('Versi satu yang aktif.');
        app(FakeEmbedClient::class)->fail = true;
        $this->reader->pages = [['page' => 1, 'text' => 'Versi dua yang gagal.']];
        $this->store->replace($doc, UploadedFile::fake()->create('v2.pdf', 10, 'application/pdf'), $this->admin);
        app(FakeEmbedClient::class)->fail = false;

        $results = $this->search->search('versi', $this->orgA->id, [$this->product->id], 'customer');

        $this->assertSame(['Versi satu yang aktif.'], array_column($results, 'content'));
    }

    public function test_deleted_document_is_excluded(): void
    {
        $doc = $this->doc('Dokumen yang akan dihapus.');
        $this->store->delete($doc, $this->admin);

        $this->assertSame([], $this->search->search('dokumen', $this->orgA->id, [$this->product->id], 'staff'));
    }

    public function test_threshold_and_top_k(): void
    {
        foreach (['Satu alpha.', 'Dua beta.', 'Tiga gamma.', 'Empat delta.'] as $t) {
            $this->doc($t);
        }

        config(['ai.min_similarity' => 0.99]);
        $exact = $this->search->search('Dua beta.', $this->orgA->id, [$this->product->id], 'customer');
        $this->assertCount(1, $exact);
        $this->assertSame('Dua beta.', $exact[0]['content']);
        $this->assertEqualsWithDelta(1.0, $exact[0]['similarity'], 0.0001);

        config(['ai.min_similarity' => -1]);
        $top = $this->search->search('apa saja', $this->orgA->id, [$this->product->id], 'customer', 2);
        $this->assertCount(2, $top);
        $this->assertGreaterThanOrEqual($top[1]['similarity'], $top[0]['similarity']);
    }

    public function test_result_carries_file_name_and_page(): void
    {
        $doc = $this->doc('Langkah reset modem.', null, 'customer', null, 'Manual Modem.pdf');

        $hit = $this->search->search('reset', $this->orgA->id, [$this->product->id], 'customer')[0];

        $this->assertSame($doc->id, $hit['document_id']);
        $this->assertSame('Manual Modem.pdf', $hit['name']);
        $this->assertSame(4, $hit['page']);
        $this->assertSame('Langkah reset modem.', $hit['content']);
    }

    public function test_no_scope_returns_empty_without_embedding(): void
    {
        $this->doc('Panduan umum produk.');
        app(FakeEmbedClient::class)->fail = true;

        $this->assertSame([], $this->search->search('panduan', null, [], 'customer'));
    }

    public function test_unknown_audience_is_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->search->search('x', $this->orgA->id, [$this->product->id], 'semua');
    }
}
