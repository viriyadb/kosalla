<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiUsageDaily;
use App\Models\InventoryItem;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\AiFeatureNotAllowed;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\AssistantPrompts;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\TicketDraftService;
use Illuminate\Http\UploadedFile;
use Tests\Feature\ApiTestCase;

/** G4 tahap 4 Task 3: draf balasan engineer (fitur 24). */
class TicketDraftServiceTest extends ApiTestCase
{
    use AssistantFixtures;

    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->ticket = Ticket::factory()->create([
            'organization_id' => $this->org->id,
            'created_by' => $this->customer->id,
            'subject' => 'Tablespace penuh',
            'description_html' => '<p>Tablespace penuh</p>',
            'inventory_item_id' => InventoryItem::where('organization_id', $this->org->id)->value('id'),
        ]);
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->userWithRole('viriyastaff')->id, 'is_internal' => true, 'body' => '<p>Server prod di 10.20.30.40</p>']);
    }

    private function draft(): array
    {
        return app(TicketDraftService::class)->draft($this->ticket);
    }

    public function test_draft_returns_content_and_sources_without_creating_comment(): void
    {
        app(FakeDocumentReader::class)->pages = [['page' => 2, 'text' => 'Tambah datafile tablespace dengan ALTER TABLESPACE']];
        app(AiDocumentStore::class)->create(UploadedFile::fake()->create('sop.pdf', 10, 'application/pdf'), $this->product->id, null, 'staff', $this->userWithRole('superadmin'));
        $before = TicketComment::count();
        $this->aiReplies("Selamat siang Bapak/Ibu,\n\nKami akan menambah datafile.");

        $draft = $this->draft();

        $this->assertSame("Selamat siang Bapak/Ibu,\n\nKami akan menambah datafile.", $draft['content']);
        $this->assertSame([['type' => 'document', 'title' => 'sop.pdf', 'page' => 2]], $draft['sources']);
        $this->assertSame($before, TicketComment::count());
    }

    public function test_draft_prompt_contains_public_comment_and_staff_document_but_no_internal_note(): void
    {
        app(FakeDocumentReader::class)->pages = [['page' => 1, 'text' => 'Tablespace penuh SOP internal']];
        app(AiDocumentStore::class)->create(UploadedFile::fake()->create('sop.pdf', 10, 'application/pdf'), $this->product->id, null, 'staff', $this->userWithRole('superadmin'));

        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->customer->id, 'is_internal' => false, 'body' => '<p>Kapan bisa normal lagi?</p>']);

        $this->draft();

        $call = $this->chat->calls[0];
        $this->assertSame(AssistantPrompts::DRAFT, $call['messages'][0]['content']);
        $this->assertStringContainsString('Kapan bisa normal lagi?', $call['messages'][1]['content']);
        $this->assertStringNotContainsString('Server prod di', $this->promptText());
        $this->assertStringNotContainsString('[Catatan internal]', $this->promptText());
        $this->assertStringContainsString('Tablespace penuh SOP internal', $call['messages'][1]['content']);
        $this->assertStringContainsString('<tiket>', $call['messages'][1]['content']);
        $this->assertStringContainsString("\nStatus tiket: Terbuka\n", $call['messages'][1]['content']);
    }

    public function test_draft_prompt_no_longer_mentions_internal_notes_but_keeps_secrecy_rule(): void
    {
        $this->assertStringNotContainsStringIgnoringCase('catatan internal', AssistantPrompts::DRAFT);
        $this->assertStringContainsString('Jangan mengutip alamat IP, kata sandi, topologi, atau nama dokumen internal', AssistantPrompts::DRAFT);
    }

    public function test_draft_refused_when_org_or_feature_off(): void
    {
        AiSetting::current()->update(['draft_enabled' => false]);
        try {
            $this->draft();
            $this->fail('harus ditolak');
        } catch (AiFeatureNotAllowed $e) {
            $this->assertSame(AiFeatureNotAllowed::MESSAGE, $e->getMessage());
        }

        AiSetting::current()->update(['draft_enabled' => true]);
        $this->org->forceFill(['ai_enabled' => false])->save();
        $this->expectException(AiFeatureNotAllowed::class);
        $this->draft();
    }

    public function test_draft_records_usage(): void
    {
        $this->draft();

        $this->assertSame(1, AiUsageDaily::where('organization_id', $this->org->id)->where('feature', 'draft')->value('count'));
        $this->assertCount(1, $this->chat->calls);
    }

    public function test_draft_strips_trailing_signature(): void
    {
        $this->aiReplies("Bapak/Ibu,\n\nKami sedang memeriksa tablespace.\n\nHormat,\nEngineer Support");

        $this->assertSame("Bapak/Ibu,\n\nKami sedang memeriksa tablespace.", $this->draft()['content']);

        $this->aiReplies("Bapak/Ibu,\n\nSudah kami tambah datafile.\n\nSalam,\nTim Viriya");
        $this->assertSame("Bapak/Ibu,\n\nSudah kami tambah datafile.", $this->draft()['content']);
    }

    public function test_draft_ai_failure_throws_unavailable(): void
    {
        $this->chat->fail = true;

        $this->expectException(AiUnavailable::class);
        $this->draft();
    }
}
