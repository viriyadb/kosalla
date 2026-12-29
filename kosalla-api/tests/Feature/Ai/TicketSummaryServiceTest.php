<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiUsageDaily;
use App\Models\Ticket;
use App\Models\TicketAiSummary;
use App\Models\TicketComment;
use App\Services\Ai\AiFeatureNotAllowed;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\AssistantPrompts;
use App\Services\Ai\TicketSummaryService;
use Tests\Feature\ApiTestCase;

/** G4 tahap 4 Task 3: ringkasan tiket (fitur 26). */
class TicketSummaryServiceTest extends ApiTestCase
{
    use AssistantFixtures;

    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id]);
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->customer->id, 'is_internal' => false, 'body' => '<p>Masih penuh</p>']);
    }

    private function summaryJson(): string
    {
        return json_encode(['masalah' => 'Tablespace penuh', 'sudah_dicoba' => 'Restart', 'posisi' => 'Menunggu engineer']);
    }

    public function test_summary_saved_with_message_count(): void
    {
        $staff = $this->userWithRole('superadmin', ['name' => 'Admin Uji']);
        $this->aiReplies($this->summaryJson());

        $s = app(TicketSummaryService::class)->summarize($this->ticket, $staff);

        $this->assertSame(['Tablespace penuh', 'Restart', 'Menunggu engineer', 1, $staff->id],
            [$s->masalah, $s->sudah_dicoba, $s->posisi, $s->message_count, $s->created_by]);
        $this->assertArrayHasKey('json', $this->chat->calls[0]['opts']);
        $this->assertSame(AssistantPrompts::SUMMARY, $this->chat->calls[0]['messages'][0]['content']);
        $latest = app(TicketSummaryService::class)->latest($this->ticket);
        $this->assertSame('Admin Uji', $latest['created_by']);
        $this->assertFalse($latest['stale']);
        $this->assertSame(1, AiUsageDaily::where('organization_id', $this->org->id)->where('feature', 'summary')->value('count'));
    }

    public function test_summary_prompt_contains_internal_note(): void
    {
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->userWithRole('viriyastaff')->id, 'is_internal' => true, 'body' => '<p>Sedang cek log backup</p>']);
        $this->aiReplies($this->summaryJson());

        app(TicketSummaryService::class)->summarize($this->ticket, $this->customer);

        $prompt = $this->chat->calls[0]['messages'][1]['content'];
        $this->assertStringContainsString('[Catatan internal]', $prompt);
        $this->assertStringContainsString('Sedang cek log backup', $prompt);
        $this->assertStringContainsString('Masih penuh', $prompt);
    }

    public function test_summary_stale_after_new_internal_note(): void
    {
        $this->aiReplies($this->summaryJson());
        app(TicketSummaryService::class)->summarize($this->ticket, $this->customer);

        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->userWithRole('viriyastaff')->id, 'is_internal' => true, 'body' => '<p>Cek disk</p>']);

        $this->assertTrue(app(TicketSummaryService::class)->latest($this->ticket)['stale']);
    }

    public function test_summary_invalid_json_throws_unavailable_and_saves_nothing(): void
    {
        foreach (['bukan json', json_encode(['masalah' => '', 'sudah_dicoba' => 'x', 'posisi' => 'y'])] as $reply) {
            $this->aiReplies($reply);
            try {
                app(TicketSummaryService::class)->summarize($this->ticket, $this->customer);
                $this->fail('harus gagal');
            } catch (AiUnavailable) {
            }
        }

        $this->assertNull(TicketAiSummary::latestFor($this->ticket->id));
        $this->assertNull(app(TicketSummaryService::class)->latest($this->ticket));
    }

    public function test_summary_prompt_forbids_guessing_and_defines_position(): void
    {
        $this->assertStringContainsString('jangan menyimpulkan', AssistantPrompts::SUMMARY);
        $this->assertStringContainsString('siapa yang sedang ditunggu (customer atau engineer)', AssistantPrompts::SUMMARY);
    }

    public function test_summary_prompt_says_closed_ticket_waits_for_nobody(): void
    {
        $this->assertStringContainsString('Bila baris "Status tiket" berisi Ditutup, "posisi" harus menyatakan tiket sudah ditutup', AssistantPrompts::SUMMARY);
        $this->assertStringContainsString('jangan menulis menunggu siapa pun', AssistantPrompts::SUMMARY);
    }

    public function test_summary_prompt_says_resolved_ticket_waits_for_nobody(): void
    {
        $this->assertStringContainsString('Bila baris "Status tiket" berisi Selesai, "posisi" harus menyatakan tiket sudah selesai', AssistantPrompts::SUMMARY);
    }

    public function test_summary_refused_when_feature_off(): void
    {
        AiSetting::current()->update(['summary_enabled' => false]);

        $this->expectException(AiFeatureNotAllowed::class);
        app(TicketSummaryService::class)->summarize($this->ticket, $this->customer);
    }
}
