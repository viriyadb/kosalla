<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiTopic;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 5 Task 3: daftar topik per visibilitas staf + penggabungan. */
class AiTopicApiTest extends ApiTestCase
{
    use AssistantFixtures;

    private Organization $orgB;
    private string $today;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->orgB = Organization::factory()->create();
        $this->orgB->forceFill(['ai_enabled' => true])->save();
        $this->today = now('Asia/Jakarta')->toDateString();
    }

    private function topic(Organization $org, string $label, int $count, ?string $date = null, ?int $productId = -1): AiTopic
    {
        return AiTopic::create([
            'recap_date' => $date ?? $this->today,
            'organization_id' => $org->id,
            'master_product_id' => $productId === -1 ? $this->product->id : $productId,
            'label' => $label,
            'approx_count' => $count,
            'ticket_ids' => range(1, $count),
        ]);
    }

    private function staffOf(Organization $org, array $attrs = []): User
    {
        $team = TeamGroup::factory()->create();
        DB::table('organization_team_groups')->insert(['organization_id' => $org->id, 'team_group_id' => $team->id, 'created_at' => now(), 'updated_at' => now()]);
        $staff = $this->userWithRole('viriyastaff', $attrs);
        $staff->teamGroups()->attach($team->id, ['role' => 'engineer-staff', 'is_active' => true]);
        Sanctum::actingAs($staff);

        return $staff;
    }

    private function labels(): array
    {
        return collect($this->getJson('/api/ai-topics')->assertOk()->json('topics'))
            ->mapWithKeys(fn ($t) => [$t['label'] => $t['approx_count']])->all();
    }

    public function test_staff_sees_only_team_org_topics_and_merged_counts(): void
    {
        $this->topic($this->org, 'Tablespace penuh', 3);
        $this->topic($this->orgB, 'tablespace penuh', 5);
        $this->topic($this->orgB, 'Rahasia org B', 2);
        $this->staffOf($this->org);

        $this->assertSame(['Tablespace penuh' => 3], $this->labels());
    }

    public function test_superadmin_sees_all_merged(): void
    {
        $first = $this->topic($this->org, 'Tablespace penuh', 3);
        $this->topic($this->orgB, 'tablespace penuh', 5);
        $this->topic($this->orgB, 'Login gagal', 2);
        $this->actingAsRole('superadmin');

        $res = $this->getJson('/api/ai-topics')->assertOk();

        $this->assertSame(['Tablespace penuh' => 8, 'Login gagal' => 2], collect($res->json('topics'))->mapWithKeys(fn ($t) => [$t['label'] => $t['approx_count']])->all());
        $res->assertJsonPath('topics.0.id', $first->id)
            ->assertJsonPath('topics.0.product.id', $this->product->id)
            ->assertJsonPath('recap_date', $this->today);
    }

    public function test_only_latest_recap_date_shown(): void
    {
        $this->topic($this->org, 'Lama', 9, now('Asia/Jakarta')->subDay()->toDateString());
        $this->topic($this->org, 'Baru', 1);
        $this->actingAsRole('superadmin');

        $this->assertSame(['Baru' => 1], $this->labels());
    }

    public function test_org_turned_off_after_recap_is_hidden(): void
    {
        $this->topic($this->org, 'Tablespace penuh', 3);
        $this->topic($this->orgB, 'Login gagal', 2);
        $this->orgB->forceFill(['ai_enabled' => false])->save();
        $this->actingAsRole('superadmin');

        $this->assertSame(['Tablespace penuh' => 3], $this->labels());
    }

    public function test_limit_returns_top_three(): void
    {
        foreach ([5, 4, 3, 2] as $n) {
            $this->topic($this->org, "Topik {$n}", $n);
        }
        $this->actingAsRole('superadmin');

        $this->assertSame(['Topik 5', 'Topik 4', 'Topik 3'], collect($this->getJson('/api/ai-topics?limit=3')->json('topics'))->pluck('label')->all());
    }

    public function test_feature_off_403_and_customer_403(): void
    {
        AiSetting::current()->update(['topics_enabled' => false]);
        $this->actingAsRole('superadmin');
        $this->getJson('/api/ai-topics')->assertForbidden();

        AiSetting::current()->update(['topics_enabled' => true]);
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/ai-topics')->assertForbidden();
    }

    public function test_can_create_article_flag(): void
    {
        $withProduct = $this->topic($this->org, 'Dengan produk', 3);
        $this->topic($this->org, 'Tanpa produk', 2, null, null);
        $this->staffOf($this->org, ['can_create' => true]);

        $topics = collect($this->getJson('/api/ai-topics')->json('topics'))->keyBy('label');
        $this->assertTrue($topics['Dengan produk']['can_create_article']);
        $this->assertFalse($topics['Tanpa produk']['can_create_article']);

        $author = $this->userWithRole('superadmin');
        $articleId = DB::table('user_articles')->insertGetId([
            'product_id' => $this->product->id, 'title' => 'A', 'body_html' => '<p>A</p>', 'status' => 'draft',
            'created_by' => $author->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $withProduct->update(['user_article_id' => $articleId]);

        $topics = collect($this->getJson('/api/ai-topics')->json('topics'))->keyBy('label');
        $this->assertFalse($topics['Dengan produk']['can_create_article']);
        $this->assertSame($articleId, $topics['Dengan produk']['user_article_id']);

        $this->staffOf($this->org, ['can_create' => false]);
        $this->assertFalse(collect($this->getJson('/api/ai-topics')->json('topics'))->keyBy('label')['Tanpa produk']['can_create_article']);
    }

    /** Sama dengan daftar tiket (ACC 2026-11-25 (b)): staf tanpa tim aktif tidak melihat topik organisasi mana pun. */
    public function test_staf_tanpa_tim_tidak_melihat_topik_apa_pun(): void
    {
        $this->topic($this->org, 'Tablespace penuh', 3);
        $this->topic($this->orgB, 'Rahasia org B', 2);
        Sanctum::actingAs($this->userWithRole('viriyastaff'));

        $this->assertSame([], $this->labels());
    }
}
