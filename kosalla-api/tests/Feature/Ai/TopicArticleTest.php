<?php

namespace Tests\Feature\Ai;

use App\Models\AiTopic;
use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\AssistantPrompts;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

/** G4 tahap 5 Task 4: "✦ Buat artikel KB" dari topik → draf user_articles (Ruling R5). */
class TopicArticleTest extends ApiTestCase
{
    use AssistantFixtures;

    private Ticket $closed;
    private AiTopic $topic;
    private AiTopic $topicB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $orgB = Organization::factory()->create();
        $orgB->forceFill(['ai_enabled' => true])->save();

        $this->closed = Ticket::factory()->create([
            'organization_id' => $this->org->id, 'created_by' => $this->customer->id, 'status' => 'closed',
            'subject' => 'Tablespace penuh', 'description_html' => '<p>USERS penuh</p>',
        ]);
        $open = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id, 'status' => 'open', 'subject' => 'Masih terbuka']);
        $engineer = $this->userWithRole('viriyastaff');
        TicketComment::create(['ticket_id' => $this->closed->id, 'user_id' => $engineer->id, 'is_internal' => false, 'body' => '<p>Tambah datafile 2GB lalu restart.</p>']);
        TicketComment::create(['ticket_id' => $this->closed->id, 'user_id' => $engineer->id, 'is_internal' => true, 'body' => '<p>Server di 10.9.9.9 rahasia</p>']);

        $date = now('Asia/Jakarta')->toDateString();
        $this->topic = AiTopic::create(['recap_date' => $date, 'organization_id' => $this->org->id, 'master_product_id' => $this->product->id,
            'label' => 'Tablespace penuh', 'approx_count' => 2, 'ticket_ids' => [$this->closed->id, $open->id]]);
        $this->topicB = AiTopic::create(['recap_date' => $date, 'organization_id' => $orgB->id, 'master_product_id' => $this->product->id,
            'label' => 'tablespace penuh', 'approx_count' => 1, 'ticket_ids' => []]);
    }

    private function articleJson(array $over = []): string
    {
        return json_encode(array_merge([
            'judul' => 'Mengatasi tablespace penuh',
            'ringkasan' => 'Tablespace USERS penuh <karena> data bertambah.',
            'langkah' => ['Tambah datafile 2GB', 'Restart layanan'],
            'catatan' => '',
        ], $over));
    }

    private function create(): \Illuminate\Testing\TestResponse
    {
        return $this->postJson("/api/ai-topics/{$this->topic->id}/article");
    }

    public function test_creates_draft_user_article_and_links_all_merged_rows(): void
    {
        $user = $this->actingAsRole('superadmin', ['can_create' => true]);
        $this->aiReplies($this->articleJson());

        $res = $this->create()->assertCreated();

        $id = $res->json('user_article_id');
        $res->assertJsonPath('edit_url', "/portal/manage/user-articles/{$id}");
        $a = DB::table('user_articles')->find($id);
        $this->assertSame(['draft', 'Mengatasi tablespace penuh', $this->product->id, $this->org->id, $user->id],
            [$a->status, $a->title, (int) $a->product_id, (int) $a->organization_id, (int) $a->created_by]);
        $this->assertSame([$id, $id], AiTopic::orderBy('id')->pluck('user_article_id')->all());
        $this->assertSame(0, DB::table('kb_articles')->where('title', 'Mengatasi tablespace penuh')->count());
    }

    public function test_second_click_returns_409_with_existing_id(): void
    {
        $this->actingAsRole('superadmin', ['can_create' => true]);
        $this->aiReplies($this->articleJson());
        $id = $this->create()->json('user_article_id');

        $this->postJson("/api/ai-topics/{$this->topicB->id}/article")->assertStatus(409)
            ->assertJsonPath('message', 'Artikel sudah ada.')
            ->assertJsonPath('user_article_id', $id);
        $this->assertSame(1, DB::table('user_articles')->count());
    }

    public function test_internal_notes_never_sent_to_ai(): void
    {
        $this->actingAsRole('superadmin', ['can_create' => true]);
        $this->aiReplies($this->articleJson());

        $this->create()->assertCreated();

        $call = $this->chat->calls[0];
        $this->assertSame(AssistantPrompts::TOPIC_ARTICLE, $call['messages'][0]['content']);
        $prompt = $call['messages'][1]['content'];
        $this->assertStringContainsString('Tambah datafile 2GB lalu restart.', $prompt);
        $this->assertStringNotContainsString('10.9.9.9', $prompt);
        $this->assertStringNotContainsString('Masih terbuka', $prompt);
    }

    public function test_no_closed_tickets_422(): void
    {
        $this->closed->update(['status' => 'open']);
        $this->actingAsRole('superadmin', ['can_create' => true]);

        $this->create()->assertStatus(422)->assertJsonPath('message', 'Belum ada tiket selesai di topik ini.');
        $this->assertSame([], $this->chat->calls);
    }

    public function test_without_can_create_403(): void
    {
        $this->actingAsRole('superadmin', ['can_create' => false]);

        $this->create()->assertForbidden()->assertJsonPath('message', 'Anda belum diberi izin membuat artikel.');
    }

    public function test_topic_without_product_422_and_unknown_topic_404(): void
    {
        $this->topic->update(['master_product_id' => null]);
        $this->actingAsRole('superadmin', ['can_create' => true]);

        $this->create()->assertStatus(422);
        $this->postJson('/api/ai-topics/999999/article')->assertNotFound();
    }

    public function test_body_html_is_escaped(): void
    {
        $this->actingAsRole('superadmin', ['can_create' => true]);
        $this->aiReplies($this->articleJson(['langkah' => ['Jalankan <script>alert(1)</script>'], 'catatan' => 'Cek & ulangi']));

        $id = $this->create()->json('user_article_id');

        $this->assertSame(
            '<p>Tablespace USERS penuh &lt;karena&gt; data bertambah.</p><h2>Langkah penyelesaian</h2><ol><li>Jalankan &lt;script&gt;alert(1)&lt;/script&gt;</li></ol><p>Cek &amp; ulangi</p>',
            DB::table('user_articles')->where('id', $id)->value('body_html')
        );
    }

    public function test_invalid_json_503_and_nothing_saved(): void
    {
        $this->actingAsRole('superadmin', ['can_create' => true]);
        $this->aiReplies($this->articleJson(['langkah' => []]));

        $this->create()->assertStatus(503)->assertJsonPath('message', AiUnavailable::MESSAGE);
        $this->assertSame(0, DB::table('user_articles')->count());
        $this->assertNull($this->topic->fresh()->user_article_id);
    }
}
