<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\InventoryItem;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\User;
use App\Services\Ai\Fake\FakeChatClient;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\Fake\FakeEmbedClient;
use Illuminate\Support\Facades\Storage;

/** Penyiapan bersama test Asisten (G4 tahap 3): AI nyala, organisasi + produk + customer. */
trait AssistantFixtures
{
    protected FakeChatClient $chat;
    protected Organization $org;
    protected MasterProduct $product;
    protected User $customer;

    protected function setUpAssistant(): void
    {
        Storage::fake('local');
        config(['ai.min_similarity' => -1, 'ai.slot_wait_seconds' => 0]);
        AiSetting::query()->delete();
        AiSetting::create(['enabled' => true, 'assistant_enabled' => true, 'draft_enabled' => true, 'topics_enabled' => true, 'summary_enabled' => true]);

        $this->chat = app(FakeChatClient::class);
        $this->chat->replies = [];
        $this->chat->calls = [];
        $this->chat->fail = false;
        app(FakeDocumentReader::class)->fail = false;
        app(FakeEmbedClient::class)->fail = false;

        $this->org = Organization::factory()->create(['name' => 'PT Uji Asisten']);
        $this->org->forceFill(['ai_enabled' => true])->save();
        $this->product = MasterProduct::factory()->create();
        InventoryItem::factory()->create(['organization_id' => $this->org->id, 'master_product_id' => $this->product->id, 'name' => 'Oracle Prod']);
        $this->customer = $this->userWithRole('custstaff', ['organization_id' => $this->org->id, 'name' => 'Customer Uji']);
    }

    /** Antrean jawaban AI palsu: penyaring lalu penjawab. */
    protected function aiReplies(string ...$replies): void
    {
        $this->chat->replies = $replies;
    }

    protected function promptText(): string
    {
        return json_encode($this->chat->calls, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
