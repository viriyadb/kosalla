<?php

namespace Tests\Feature\Penugasan;

use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Ticket;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Sisipkan artikel KB di balasan (fitur 21 fase 2). */
class InsertKbArticleTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari']);
        $cust = $this->customer($org, $location);
        $pg = MasterProduct::factory()->create(['name' => 'PostgreSQL Enterprise', 'team_group_id' => $db->id]);
        $other = MasterProduct::factory()->create(['name' => 'Oracle Gateway']);
        // Produk dimiliki org = item inventaris aktif dengan nama sama (OwnedMasterProductService).
        InventoryItem::factory()->create(['organization_id' => $org->id, 'master_product_id' => $pg->id, 'name' => 'PostgreSQL Enterprise', 'is_active' => true]);
        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id, 'created_by' => $cust->id, 'assigned_to' => $sari->id,
            'team_group_id' => $db->id, 'status' => 'open', 'subject' => 'Query laporan stok lambat setelah migrasi',
        ]);

        $a = [
            'slow'    => $this->article($pg->id, 'Mengatasi query lambat setelah migrasi', 'query-lambat'),
            'stok'    => $this->article($pg->id, 'Laporan stok tidak muncul', 'laporan-stok'),
            'backup'  => $this->article($pg->id, 'Backup harian gagal', 'backup-gagal'),
            'draft'   => $this->article($pg->id, 'Query lambat (draf)', 'query-draf', 'draft'),
            'foreign' => $this->article($other->id, 'Query lambat di Oracle', 'oracle-lambat'),
        ];

        $this->s = compact('org', 'db', 'sari', 'cust', 'ticket', 'a');
    }

    private function article(int $productId, string $title, string $slug, string $status = 'published'): int
    {
        return DB::table('kb_articles')->insertGetId([
            'product_id' => $productId, 'title' => $title, 'slug' => $slug, 'body_html' => "<p>Isi {$title}</p>",
            'status' => $status, 'published_at' => $status === 'published' ? now() : null,
            'created_by' => $this->userWithRole('superadmin')->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function reply(array $data)
    {
        return $this->postJson("/api/tickets/{$this->s['ticket']->id}/comments", $data + ['body' => '<p>Silakan baca artikel ini.</p>']);
    }

    public function test_candidates_are_suggested_from_the_subject_and_only_published_owned_articles(): void
    {
        Sanctum::actingAs($this->s['sari']);

        $res = $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/kb-candidates")->assertOk();

        // "query", "lambat", "migrasi" cocok 3 kata; "laporan", "stok" cocok 2 kata.
        $this->assertSame(['Mengatasi query lambat setelah migrasi', 'Laporan stok tidak muncul'], array_column($res->json('data'), 'title'));
        $this->assertSame('PostgreSQL Enterprise', $res->json('data.0.product_name'));
        $this->assertSame(0, $res->json('data.0.uses'));
    }

    public function test_candidates_search_by_title(): void
    {
        Sanctum::actingAs($this->s['sari']);

        $res = $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/kb-candidates?q=backup")->assertOk();

        $this->assertSame(['Backup harian gagal'], array_column($res->json('data'), 'title'));
    }

    public function test_candidates_are_for_staff_who_can_view_the_ticket(): void
    {
        Sanctum::actingAs($this->s['cust']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/kb-candidates")->assertForbidden();

        Sanctum::actingAs($this->userWithRole('viriyastaff'));
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/kb-candidates")->assertForbidden();
    }

    public function test_staff_inserts_articles_into_a_public_reply_and_usage_is_counted(): void
    {
        Sanctum::actingAs($this->s['sari']);
        $a = $this->s['a'];

        $res = $this->reply(['kb_article_ids' => [$a['slow'], $a['draft'], $a['foreign']]])->assertCreated();

        $this->assertSame([['Mengatasi query lambat setelah migrasi', 'query-lambat', 'PostgreSQL Enterprise']],
            array_map(fn ($x) => [$x['title'], $x['slug'], $x['product_name']], $res->json('articles')));
        $this->assertSame(1, DB::table('ticket_comment_articles')->count());

        $uses = collect($this->getJson("/api/portal/tickets/{$this->s['ticket']->id}/kb-candidates?q=query")->json('data'))->keyBy('title');
        $this->assertSame(1, $uses['Mengatasi query lambat setelah migrasi']['uses']);

        // Daftar komentar ikut membawa kartu artikel.
        Sanctum::actingAs($this->s['cust']);
        $this->getJson("/api/tickets/{$this->s['ticket']->id}/comments")->assertOk()->assertJsonPath('comments.0.articles.0.title', 'Mengatasi query lambat setelah migrasi');
    }

    public function test_at_most_three_articles_and_never_in_internal_notes_or_from_customers(): void
    {
        $a = $this->s['a'];
        Sanctum::actingAs($this->s['sari']);
        $this->reply(['kb_article_ids' => [1, 2, 3, 4]])->assertStatus(422)->assertJsonValidationErrors('kb_article_ids');
        $this->reply(['kb_article_ids' => [$a['slow']], 'is_internal' => true])->assertCreated()->assertJsonPath('articles', []);

        Sanctum::actingAs($this->s['cust']);
        $this->reply(['kb_article_ids' => [$a['slow']]])->assertCreated()->assertJsonPath('articles', []);

        $this->assertSame(0, DB::table('ticket_comment_articles')->count());
    }

    public function test_customer_reads_an_inserted_article_inside_the_ticket_only(): void
    {
        $a = $this->s['a'];
        Sanctum::actingAs($this->s['sari']);
        $this->reply(['kb_article_ids' => [$a['slow']]])->assertCreated();

        Sanctum::actingAs($this->s['cust']);
        $this->getJson("/api/tickets/{$this->s['ticket']->id}/articles/{$a['slow']}")->assertOk()
            ->assertJsonPath('data.title', 'Mengatasi query lambat setelah migrasi')
            ->assertJsonPath('data.body_html', '<p>Isi Mengatasi query lambat setelah migrasi</p>');
        // Artikel yang tidak disisipkan di tiket ini tidak bisa dibuka lewat jalur ini.
        $this->getJson("/api/tickets/{$this->s['ticket']->id}/articles/{$a['backup']}")->assertNotFound();

        // Customer organisasi lain tidak bisa.
        [$org2, $loc2] = $this->orgWithContract();
        Sanctum::actingAs($this->customer($org2, $loc2));
        $this->getJson("/api/tickets/{$this->s['ticket']->id}/articles/{$a['slow']}")->assertForbidden();
    }
}
