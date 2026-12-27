<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiUsageDaily;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\Ai\AiUnavailable;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 4 Task 4: API draf + ringkasan tiket untuk staf. */
class TicketAiApiTest extends ApiTestCase
{
    use AssistantFixtures;

    private Ticket $ticket;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'created_by' => $this->customer->id]);
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->customer->id, 'is_internal' => false, 'body' => '<p>Tolong</p>']);
    }

    private function base(): string
    {
        return "/api/tickets/{$this->ticket->id}/ai";
    }

    public function test_flags_follow_gate_and_include_latest_summary(): void
    {
        $this->actingAsRole('superadmin', ['name' => 'Admin Uji']);
        $this->getJson($this->base())->assertOk()->assertExactJson(['draft' => true, 'summary' => true, 'latest_summary' => null]);

        $this->postJson($this->base() . '/summary')->assertOk();
        AiSetting::current()->update(['draft_enabled' => false]);

        $this->getJson($this->base())->assertOk()
            ->assertJsonPath('draft', false)
            ->assertJsonPath('summary', true)
            ->assertJsonPath('latest_summary.created_by', 'Admin Uji')
            ->assertJsonPath('latest_summary.stale', false);
    }

    public function test_draft_and_summary_endpoints(): void
    {
        $this->actingAsRole('superadmin');
        $this->aiReplies('Draf balasan contoh.');

        $this->postJson($this->base() . '/draft')->assertOk()
            ->assertJsonPath('content', 'Draf balasan contoh.')
            ->assertJsonPath('sources', []);

        $this->postJson($this->base() . '/summary')->assertOk()
            ->assertJsonPath('masalah', 'Contoh masalah dari AI palsu.')
            ->assertJsonPath('posisi', 'Contoh posisi dari AI palsu.')
            ->assertJsonPath('stale', false);
        $this->assertSame(1, TicketComment::where('ticket_id', $this->ticket->id)->count());
    }

    public function test_draft_closed_ticket_422_without_ai_call_or_usage(): void
    {
        $this->actingAsRole('superadmin');

        foreach (['closed', 'close'] as $status) {
            $this->ticket->update(['status' => $status, 'closed_at' => now()]);
            $this->postJson($this->base() . '/draft')->assertStatus(422)
                ->assertJsonPath('message', 'Tiket ini sudah ditutup, draf balasan tidak bisa dibuat.');
        }

        $this->assertSame([], $this->chat->calls);
        $this->assertSame(0, AiUsageDaily::where('organization_id', $this->org->id)->count());
    }

    public function test_summary_closed_ticket_still_allowed(): void
    {
        $this->actingAsRole('superadmin');
        $this->ticket->update(['status' => 'closed', 'closed_at' => now()]);

        $this->postJson($this->base() . '/summary')->assertOk();

        $this->assertStringContainsString("\nStatus tiket: Ditutup (", $this->chat->calls[0]['messages'][1]['content']);
    }

    public function test_summary_without_changes_is_not_stale(): void
    {
        $this->actingAsRole('superadmin');
        $this->postJson($this->base() . '/summary')->assertOk()
            ->assertJsonPath('stale', false)
            ->assertJsonPath('stale_reason', null);

        $this->travel(5)->minutes();

        $this->getJson($this->base())->assertOk()
            ->assertJsonPath('latest_summary.stale', false)
            ->assertJsonPath('latest_summary.stale_reason', null);
    }

    public function test_summary_stale_after_new_message(): void
    {
        $this->actingAsRole('superadmin');
        $this->postJson($this->base() . '/summary')->assertOk();
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->customer->id, 'is_internal' => false, 'body' => '<p>Ada kabar?</p>']);

        $this->assertStale('new_messages');
    }

    public function test_summary_stale_after_ticket_closed_until_summarized_again(): void
    {
        $this->actingAsRole('superadmin');
        $this->postJson($this->base() . '/summary')->assertOk();

        $this->travel(5)->minutes();
        $this->patchJson("/api/tickets/{$this->ticket->id}/close")->assertOk();
        $this->assertStale('ticket_closed');

        // Penutupan lebih penting daripada pesan baru: "posisi" lama sudah pasti salah.
        TicketComment::create(['ticket_id' => $this->ticket->id, 'user_id' => $this->customer->id, 'is_internal' => false, 'body' => '<p>Terima kasih</p>']);
        $this->assertStale('ticket_closed');

        $this->travel(5)->minutes();
        $this->postJson($this->base() . '/summary')->assertOk()
            ->assertJsonPath('stale', false)
            ->assertJsonPath('stale_reason', null);
    }

    private function assertStale(string $reason): void
    {
        $this->getJson($this->base())->assertOk()
            ->assertJsonPath('latest_summary.stale', true)
            ->assertJsonPath('latest_summary.stale_reason', $reason);
    }

    public function test_staff_outside_visibility_403_without_ai_call(): void
    {
        $staff = $this->userWithRole('viriyastaff');
        $team = TeamGroup::factory()->create();
        $staff->teamGroups()->attach($team->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $other = \App\Models\Organization::factory()->create();
        DB::table('organization_team_groups')->insert(['organization_id' => $other->id, 'team_group_id' => $team->id, 'created_at' => now(), 'updated_at' => now()]);
        Sanctum::actingAs($staff);

        $this->getJson($this->base())->assertForbidden();
        $this->postJson($this->base() . '/draft')->assertForbidden();
        $this->postJson($this->base() . '/summary')->assertForbidden();
        $this->assertSame([], $this->chat->calls);
    }

    public function test_customer_403(): void
    {
        Sanctum::actingAs($this->customer);

        $this->getJson($this->base())->assertForbidden();
        $this->postJson($this->base() . '/draft')->assertForbidden();
    }

    public function test_tiket_tertutup_tetap_403_untuk_yang_tidak_berhak_bukan_422(): void
    {
        $this->ticket->update(['status' => 'closed', 'closed_at' => now()]);

        // Customer: tidak boleh tahu apa pun, termasuk bahwa tiketnya sudah ditutup.
        Sanctum::actingAs($this->customer);
        $this->postJson($this->base() . '/draft')->assertForbidden();
        $this->postJson($this->base() . '/summary')->assertForbidden();

        // Staf di luar cakupan tiket.
        $staff = $this->userWithRole('viriyastaff');
        $team = TeamGroup::factory()->create();
        $staff->teamGroups()->attach($team->id, ['role' => 'engineer-staff', 'is_active' => true]);
        Sanctum::actingAs($staff);
        $this->postJson($this->base() . '/draft')->assertForbidden();

        // Fitur AI organisasi mati: tetap 403, bukan 422.
        $this->actingAsRole('superadmin');
        $this->org->forceFill(['ai_enabled' => false])->save();
        $this->postJson($this->base() . '/draft')->assertForbidden()
            ->assertJsonPath('message', 'Fitur AI tidak tersedia untuk organisasi tiket ini.');

        // Hanya staf yang berhak, dengan fitur menyala, yang menerima 422.
        $this->org->forceFill(['ai_enabled' => true])->save();
        $this->postJson($this->base() . '/draft')->assertStatus(422);
        $this->assertSame([], $this->chat->calls);
    }

    public function test_feature_off_403_message(): void
    {
        $this->actingAsRole('superadmin');
        $this->org->forceFill(['ai_enabled' => false])->save();

        $this->getJson($this->base())->assertOk()->assertJsonPath('draft', false)->assertJsonPath('summary', false);
        $this->postJson($this->base() . '/draft')->assertForbidden()
            ->assertJsonPath('message', 'Fitur AI tidak tersedia untuk organisasi tiket ini.');
        $this->postJson($this->base() . '/summary')->assertForbidden();
    }

    public function test_ai_down_503(): void
    {
        $this->actingAsRole('superadmin');
        $this->chat->fail = true;

        $this->postJson($this->base() . '/draft')->assertStatus(503)->assertJsonPath('message', AiUnavailable::MESSAGE);
        $this->postJson($this->base() . '/summary')->assertStatus(503)->assertJsonPath('message', AiUnavailable::MESSAGE);
    }
}
