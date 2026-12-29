<?php

namespace Tests\Feature\Ai;

use App\Services\Ai\AiBusy;
use App\Services\Ai\AiUnavailable;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 6: API Asisten untuk customer di portal. */
class PortalAssistantApiTest extends ApiTestCase
{
    use AssistantFixtures;

    private const BASE = '/api/portal/assistant';

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        Sanctum::actingAs($this->customer);
    }

    private function newConversation(): int
    {
        return $this->postJson(self::BASE . '/conversations')->assertCreated()->json('id');
    }

    public function test_customer_full_flow_question_feedback_resolve(): void
    {
        $id = $this->newConversation();
        $this->aiReplies('lanjut', "[[BELUM_TERJAWAB]]\nMaaf, belum tersedia.");

        $res = $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Lisensi habis?'])->assertOk();
        $res->assertJsonPath('outcome', 'belum_terjawab')
            ->assertJsonPath('offer_ticket', true)
            ->assertJsonPath('messages.0.content', 'Lisensi habis?')
            ->assertJsonPath('messages.1.content', 'Maaf, belum tersedia.')
            ->assertJsonPath('messages.1.unanswered', true);

        $messageId = $res->json('messages.1.id');
        $this->postJson(self::BASE . "/messages/{$messageId}/feedback", ['answered' => true])
            ->assertOk()->assertJsonPath('outcome', 'terjawab')->assertJsonPath('messages.1.feedback', 'terjawab');

        $this->postJson(self::BASE . "/conversations/{$id}/resolve")->assertOk()->assertJsonPath('outcome', 'terjawab');
        $this->getJson(self::BASE . "/conversations/{$id}")->assertOk()->assertJsonCount(2, 'messages');
    }

    public function test_other_customer_conversation_is_404(): void
    {
        $id = $this->newConversation();
        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])->assertOk();
        $messageId = $this->getJson(self::BASE . "/conversations/{$id}")->json('messages.1.id');

        Sanctum::actingAs($this->userWithRole('custstaff', ['organization_id' => $this->org->id]));

        $this->getJson(self::BASE . "/conversations/{$id}")->assertNotFound();
        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])->assertNotFound();
        $this->postJson(self::BASE . "/messages/{$messageId}/feedback", ['answered' => true])->assertNotFound();
        $this->postJson(self::BASE . "/conversations/{$id}/resolve")->assertNotFound();
        $this->postJson(self::BASE . "/conversations/{$id}/ticket-draft")->assertNotFound();
    }

    public function test_org_off_returns_403_message(): void
    {
        $id = $this->newConversation();
        $this->org->forceFill(['ai_enabled' => false])->save();

        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])
            ->assertForbidden()->assertJsonPath('message', 'Asisten tidak tersedia untuk organisasi Anda.');
        $this->postJson(self::BASE . '/conversations')->assertForbidden();
    }

    public function test_staff_cannot_use_portal_assistant(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->postJson(self::BASE . '/conversations')->assertForbidden();
        $this->actingAsRole('superadmin');
        $this->postJson(self::BASE . '/conversations')->assertForbidden();
    }

    public function test_ai_down_is_recorded_in_admin_error_log_once_per_ten_minutes(): void
    {
        $id = $this->newConversation();
        $this->chat->fail = true;
        $ask = fn () => $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])->assertStatus(503);

        $ask();
        $ask();

        $log = \App\Models\ErrorLog::query()->get();
        $this->assertCount(1, $log, 'Server AI mati lama tidak boleh membanjiri Log Error.');
        $this->assertSame('AiUnavailable', $log[0]->class);
        $this->assertStringContainsString('Server AI palsu disetel gagal', $log[0]->message);
        $this->assertStringContainsString("portal/assistant/conversations/{$id}/messages", $log[0]->page);

        $this->travel(11)->minutes();
        $ask();
        $this->assertSame(2, \App\Models\ErrorLog::count());
    }

    public function test_ai_down_returns_503_friendly_and_busy_429(): void
    {
        $id = $this->newConversation();
        $this->chat->fail = true;

        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])
            ->assertStatus(503)->assertJsonPath('message', AiUnavailable::MESSAGE);

        $this->chat->fail = false;
        $locks = [Cache::lock('ai-slot-0', 60), Cache::lock('ai-slot-1', 60)];
        array_walk($locks, fn ($l) => $l->get());
        try {
            $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo lagi'])
                ->assertStatus(429)->assertJsonPath('message', AiBusy::MESSAGE);
        } finally {
            array_walk($locks, fn ($l) => $l->release());
        }

        $this->assertSame(['Halo', 'Halo lagi'], collect($this->getJson(self::BASE . "/conversations/{$id}")->json('messages'))->pluck('content')->all());
    }

    public function test_text_validation_422(): void
    {
        $id = $this->newConversation();

        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => ''])->assertStatus(422);
        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => str_repeat('a', 2001)])->assertStatus(422);
    }

    public function test_feedback_on_own_question_is_422(): void
    {
        $id = $this->newConversation();
        $userMessageId = $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Halo'])->json('messages.0.id');

        $this->postJson(self::BASE . "/messages/{$userMessageId}/feedback", ['answered' => true])->assertStatus(422);
    }

    public function test_ticket_draft_endpoint(): void
    {
        $id = $this->newConversation();
        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'Database lambat'])->assertOk();
        $this->aiReplies(json_encode(['subject' => 'Database lambat', 'description' => 'Lambat sejak kemarin.', 'inventory_item_id' => null]));

        $this->postJson(self::BASE . "/conversations/{$id}/ticket-draft")->assertOk()
            ->assertExactJson(['subject' => 'Database lambat', 'description' => 'Lambat sejak kemarin.', 'inventory_item_id' => null]);
    }

    public function test_contoh_pertanyaan_untuk_customer(): void
    {
        \Illuminate\Support\Facades\DB::table('kb_articles')->insert([
            'product_id' => $this->product->id, 'title' => 'Reset password user database', 'slug' => 'reset-pw-' . uniqid(),
            'body_html' => '<p>x</p>', 'status' => 'published', 'created_by' => $this->userWithRole('superadmin')->id,
            'published_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->getJson(self::BASE . '/suggestions')->assertOk()->assertJsonPath('data', ['Reset password user database']);
    }

    public function test_pertanyaan_produk_lain_menawarkan_tiket_dan_ditandai(): void
    {
        $this->product->update(['name' => 'Oracle Database']);
        \App\Models\MasterProduct::factory()->create(['name' => 'BI-FAST Middleware']);
        $id = $this->newConversation();
        $this->aiReplies('lanjut');

        $this->postJson(self::BASE . "/conversations/{$id}/messages", ['text' => 'bifast error'])->assertOk()
            ->assertJsonPath('outcome', 'produk_lain')
            ->assertJsonPath('offer_ticket', true)
            ->assertJsonPath('messages.1.other_product', true)
            ->assertJsonPath('messages.1.unanswered', false)
            ->assertJsonPath('messages.1.sources', []);
    }
}
