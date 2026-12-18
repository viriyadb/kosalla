<?php

namespace Tests\Feature\Sla;

use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\Sla\SlaReportService;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Redesign portal (SPEC 2026-12-18 §7.1–7.2): giliran SLA berjalan per tiket + beranda staf. */
class SlaRunningTurnTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-17 10:00:00', 'UTC'));
        SlaSetting::query()->delete();
        SlaSetting::create(['viriya_value' => 4, 'viriya_unit' => 'jam', 'customer_value' => 2, 'customer_unit' => 'hari', 'business_hours' => false]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function reply(Ticket $t, $user, int $minutesAgo, bool $hold = false): void
    {
        TicketComment::create(['ticket_id' => $t->id, 'user_id' => $user->id, 'body' => 'x', 'is_internal' => false, 'sla_hold' => $hold])
            ->forceFill(['created_at' => now()->subMinutes($minutesAgo)])->save();
    }

    public function test_giliran_berjalan_per_tiket(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $andi = $this->member($team);
        $cust = $this->customer($org, $location);
        $late = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'created_at' => now()->subHours(5)]);
        $answered = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'created_at' => now()->subHours(2)]);
        $this->reply($answered, $andi, 60);
        $hold = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'created_at' => now()->subHours(2)]);
        $this->reply($hold, $andi, 30, true);

        $turns = app(SlaReportService::class)->runningTurns(Ticket::whereIn('id', [$late->id, $answered->id, $hold->id])->get());

        $this->assertSame(['side' => 'viriya', 'minutes_left' => -60, 'late' => true], $turns[$late->id]);
        $this->assertSame('customer', $turns[$answered->id]['side']);
        $this->assertFalse($turns[$answered->id]['late']);
        $this->assertSame(['side' => 'work', 'minutes_left' => null, 'late' => false], $turns[$hold->id]);
    }

    public function test_tiket_saya_membawa_sla_dan_tiket_internal_tanpa_sla(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $andi = $this->member($team);
        $cust = $this->customer($org, $location);
        $t = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'assigned_to' => $andi->id, 'team_group_id' => $team->id, 'status' => 'open', 'created_at' => now()->subHours(5)]);
        $int = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $andi->id, 'assigned_to' => $andi->id, 'status' => 'open', 'is_internal' => true]);
        Sanctum::actingAs($andi);

        $rows = collect($this->getJson('/api/portal/my-tickets')->assertOk()->json('data'))->keyBy('id');

        $this->assertTrue($rows[$t->id]['sla']['late']);
        $this->assertSame('viriya', $rows[$t->id]['sla']['side']);
        $this->assertNull($rows[$int->id]['sla']);
    }

    public function test_beranda_staf_urutkan_yang_lewat_sla_di_atas(): void
    {
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Engineer']);
        $cust = $this->customer($org, $location);
        $fresh = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'created_at' => now()->subMinutes(30)]);
        $late = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'created_at' => now()->subHours(5)]);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'closed', 'closed_at' => now()->subDay()]);
        Sanctum::actingAs($andi);

        $res = $this->getJson('/api/portal/home/staff')->assertOk();

        $this->assertSame([$late->id, $fresh->id], array_column($res->json('urgent'), 'id'));
        $res->assertJsonPath('first_name', 'Andi')
            ->assertJsonPath('late_count', 1)
            ->assertJsonPath('waiting_count', 2)
            ->assertJsonPath('open_count', 2)
            ->assertJsonPath('target_minutes', 240)
            ->assertJsonPath('urgent.0.sla.late', true)
            ->assertJsonPath('urgent.0.organization', $org->name);
    }

    public function test_staf_tanpa_tim_dapat_daftar_kosong_dan_customer_ditolak(): void
    {
        Sanctum::actingAs($this->userWithRole('viriyastaff'));
        $this->getJson('/api/portal/home/staff')->assertOk()->assertJsonPath('urgent', [])->assertJsonPath('open_count', 0);

        [$org, $location] = $this->orgWithContract();
        Sanctum::actingAs($this->customer($org, $location));
        $this->getJson('/api/portal/home/staff')->assertForbidden();
    }
}
