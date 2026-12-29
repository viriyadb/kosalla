<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiTopic;
use App\Models\AiUsageDaily;
use App\Models\InventoryItem;
use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Ai\AssistantPrompts;
use App\Services\Ai\TopicRecapService;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

/** G4 tahap 5 Task 2: rekap topik harian (fitur 25). */
class TopicRecapTest extends ApiTestCase
{
    use AssistantFixtures;

    private int $itemId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->itemId = InventoryItem::where('organization_id', $this->org->id)->value('id');
    }

    private function ticket(string $subject, ?int $itemId = null, ?Organization $org = null, ?User $by = null, int $daysAgo = 1, string $desc = '<p>Detail</p>'): Ticket
    {
        return Ticket::factory()->create([
            'organization_id' => ($org ?? $this->org)->id,
            'created_by' => ($by ?? $this->customer)->id,
            'subject' => $subject,
            'description_html' => $desc,
            'inventory_item_id' => $itemId,
            'created_at' => now()->subDays($daysAgo),
        ]);
    }

    private function topics(array $topics): string
    {
        return json_encode(['topics' => $topics]);
    }

    private function recap(): int
    {
        return app(TopicRecapService::class)->recap(Carbon::now('Asia/Jakarta'));
    }

    public function test_recap_groups_by_org_and_product_with_counts(): void
    {
        $a = $this->ticket('Tablespace penuh', $this->itemId);
        $b = $this->ticket('Tablespace USERS penuh', $this->itemId);
        $c = $this->ticket('Login gagal', $this->itemId);
        $this->aiReplies($this->topics([['label' => 'Tablespace penuh', 'nomor' => [2, 3]], ['label' => 'Login gagal', 'nomor' => [1]]]));

        $this->assertSame(2, $this->recap());

        $rows = AiTopic::orderByDesc('approx_count')->get();
        $this->assertSame(['Tablespace penuh', 'Login gagal'], $rows->pluck('label')->all());
        $this->assertSame([2, 1], $rows->pluck('approx_count')->all());
        $this->assertEqualsCanonicalizing([$a->id, $b->id], $rows[0]->ticket_ids);
        $this->assertSame([$c->id], $rows[1]->ticket_ids);
        $this->assertSame($this->product->id, $rows[0]->master_product_id);
        $this->assertSame(now('Asia/Jakarta')->toDateString(), $rows[0]->recap_date->toDateString());
        $this->assertSame(1, AiUsageDaily::where('organization_id', $this->org->id)->where('feature', 'topics')->value('count'));
    }

    public function test_invalid_or_duplicate_numbers_are_dropped(): void
    {
        $this->ticket('A');
        $this->ticket('B');
        $this->aiReplies($this->topics([['label' => 'Topik A', 'nomor' => [1, 1, 99, 0]], ['label' => 'Topik B', 'nomor' => [1]], ['label' => 'Kosong', 'nomor' => [42]]]));

        $this->recap();

        $this->assertSame(['Topik A' => 1], AiTopic::pluck('approx_count', 'label')->all());
    }

    public function test_label_strips_org_and_reporter_names(): void
    {
        $this->ticket('A');
        $this->ticket('B');
        $this->aiReplies($this->topics([
            ['label' => 'Error login di PT Uji Asisten oleh Customer Uji', 'nomor' => [1]],
            ['label' => 'customer uji', 'nomor' => [2]],
        ]));

        $this->recap();

        $this->assertSame(['Error login di oleh'], AiTopic::pluck('label')->all());
    }

    public function test_skips_orgs_with_ai_off_and_small_groups_and_old_tickets(): void
    {
        $off = Organization::factory()->create();
        $offUser = $this->userWithRole('custstaff', ['organization_id' => $off->id]);
        $this->ticket('X', null, $off, $offUser);
        $this->ticket('Y', null, $off, $offUser);
        $this->ticket('Satu-satunya', $this->itemId);
        $this->ticket('Lama 1', null, null, null, 9);
        $this->ticket('Lama 2', null, null, null, 10);

        $this->assertSame(0, $this->recap());
        $this->assertSame([], $this->chat->calls);
    }

    public function test_rerun_same_day_replaces_rows(): void
    {
        $this->ticket('A');
        $this->ticket('B');
        $this->aiReplies($this->topics([['label' => 'Lama', 'nomor' => [1, 2]]]), $this->topics([['label' => 'Baru', 'nomor' => [1, 2]]]));

        $this->recap();
        $this->recap();

        $this->assertSame(['Baru'], AiTopic::pluck('label')->all());
    }

    public function test_feature_off_does_nothing(): void
    {
        $this->ticket('A');
        $this->ticket('B');
        AiSetting::current()->update(['topics_enabled' => false]);

        $this->assertSame(0, $this->recap());
        $this->assertSame([], $this->chat->calls);
    }

    public function test_one_group_failure_does_not_stop_others(): void
    {
        $this->ticket('A', $this->itemId);
        $this->ticket('B', $this->itemId);
        $this->ticket('C');
        $this->ticket('D');
        $this->aiReplies('bukan json', $this->topics([['label' => 'Tanpa produk', 'nomor' => [1, 2]]]));

        $this->assertSame(1, $this->recap());
        $this->assertSame(['Tanpa produk'], AiTopic::pluck('label')->all());
    }

    public function test_input_is_redacted_and_numbered(): void
    {
        $this->ticket('Login gagal', null, null, null, 2, '<p>password=Rahasia#1 tidak bisa</p>');
        $this->ticket('Tablespace penuh', null, null, null, 1);

        $this->recap();

        $call = $this->chat->calls[0];
        $this->assertSame(AssistantPrompts::TOPICS, $call['messages'][0]['content']);
        $user = $call['messages'][1]['content'];
        $this->assertStringContainsString("1. Tablespace penuh — Detail", $user);
        $this->assertStringContainsString('2. Login gagal — password=[DISAMARKAN] tidak bisa', $user);
        $this->assertStringNotContainsString('Rahasia#1', $user);
        $this->assertArrayHasKey('json', $call['opts']);
    }

    public function test_command_is_scheduled_daily_at_six_jakarta(): void
    {
        $events = collect(app(\Illuminate\Console\Scheduling\Schedule::class)->events())
            ->filter(fn ($e) => str_contains((string) $e->command, 'ai:topics'));

        $this->assertCount(1, $events);
        $this->assertSame('0 6 * * *', $events->first()->expression);
        $this->assertSame('Asia/Jakarta', $events->first()->timezone);
    }

    public function test_sync_command_runs_recap(): void
    {
        $this->ticket('A');
        $this->ticket('B');
        $this->aiReplies($this->topics([['label' => 'Topik', 'nomor' => [1, 2]]]));

        $this->artisan('ai:topics', ['--sync' => true])->assertSuccessful();

        $this->assertSame(1, AiTopic::count());
    }
}
