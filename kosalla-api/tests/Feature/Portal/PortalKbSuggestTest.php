<?php

namespace Tests\Feature\Portal;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class PortalKbSuggestTest extends ApiTestCase
{
    private Organization $org;
    private MasterProduct $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $this->org->id]);
        $this->product = $this->ownedProduct($this->org, 'Oracle Database');
    }

    private function ownedProduct(Organization $org, string $name): MasterProduct
    {
        $product = MasterProduct::factory()->create(['name' => $name]);
        InventoryItem::factory()->create(['organization_id' => $org->id, 'name' => $name, 'is_active' => true]);

        return $product;
    }

    private function article(array $overrides = []): void
    {
        $author = User::factory()->create();
        DB::table('kb_articles')->insert(array_merge([
            'product_id' => $this->product->id,
            'title' => 'Judul',
            'slug' => 'kb-' . uniqid(),
            'body_html' => '<p>Isi</p>',
            'status' => 'published',
            'published_at' => now(),
            'created_by' => $author->id,
            'published_by' => $author->id,
            'created_at' => now(),
            'updated_at' => now(),
        ], $overrides));
    }

    private function suggest(string $q)
    {
        return $this->getJson('/api/portal/kb/suggest?q=' . urlencode($q))->assertOk();
    }

    public function test_title_match_ranks_above_body_match(): void
    {
        $this->article(['title' => 'Panduan umum', 'slug' => 'body-only', 'body_html' => '<p>Koneksi diputus firewall</p>']);
        $this->article(['title' => 'Koneksi aplikasi terputus', 'slug' => 'title-hit']);

        $res = $this->suggest('Koneksi putus tiap 30 menit');

        $this->assertSame(['title-hit', 'body-only'], array_column($res->json('data'), 'slug'));
        $this->assertSame(['koneksi', 'putus', 'menit'], $res->json('data.0.keywords'));
    }

    public function test_only_published_articles_of_owned_products_appear(): void
    {
        $this->article(['title' => 'Backup gagal draft', 'slug' => 'draft', 'status' => 'draft', 'published_at' => null]);
        $other = MasterProduct::factory()->create(['name' => 'Produk Lain']);
        $this->article(['title' => 'Backup gagal produk lain', 'slug' => 'other', 'product_id' => $other->id]);
        $this->article(['title' => 'Backup gagal disk penuh', 'slug' => 'ok']);

        $this->assertSame(['ok'], array_column($this->suggest('backup gagal')->json('data'), 'slug'));
    }

    public function test_returns_at_most_three(): void
    {
        foreach (range(1, 5) as $i) {
            $this->article(['title' => "Laporan stok {$i}", 'slug' => "lap-{$i}"]);
        }

        $this->assertCount(3, $this->suggest('laporan stok')->json('data'));
    }

    public function test_stopwords_only_returns_empty(): void
    {
        $this->article(['title' => 'Yang dan di ke dari']);

        $this->assertSame([], $this->suggest('yang tidak bisa di')->json('data'));
    }

    public function test_like_wildcards_are_literal(): void
    {
        $this->article(['title' => 'Artikel apa saja', 'slug' => 'any']);

        $this->assertSame([], $this->suggest('100% ___')->json('data'));
    }

    public function test_excerpt_is_plain_text_and_trimmed(): void
    {
        $this->article(['title' => 'Replikasi tertinggal', 'body_html' => '<p><b>Log</b> replikasi ' . str_repeat('panjang ', 40) . '</p>']);

        $excerpt = $this->suggest('replikasi')->json('data.0.excerpt');

        $this->assertStringStartsWith('Log replikasi panjang', $excerpt);
        $this->assertStringNotContainsString('<', $excerpt);
        $this->assertStringEndsWith('…', $excerpt);
        $this->assertLessThanOrEqual(141, mb_strlen($excerpt));
    }

    public function test_excerpt_is_taken_around_a_body_match_far_in_the_text(): void
    {
        $this->article(['title' => 'Koneksi terputus', 'body_html' => '<p>' . str_repeat('Pembuka panjang. ', 20) . 'Lalu restart service listener.</p>']);

        $excerpt = $this->suggest('restart')->json('data.0.excerpt');

        $this->assertStringStartsWith('…', $excerpt);
        $this->assertStringContainsString('restart service listener.', $excerpt);
        $this->assertLessThanOrEqual(142, mb_strlen($excerpt));
    }
}
