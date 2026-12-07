<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\UserUnavailability;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Ketersediaan PIC (fitur 10): daftar, tandai, dan akhiri oleh Team Lead. */
class AvailabilityEndpointTest extends ApiTestCase
{
    use PenugasanFixtures;

    private const FORBIDDEN = 'Hanya Team Lead divisi ini yang boleh mengatur ketersediaan anggotanya.';

    protected function setUp(): void
    {
        parent::setUp();
        // 1 Des 2026 10.00 WIB
        Carbon::setTestNow(Carbon::parse('2026-12-01 03:00:00', 'UTC'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function setupTeam(): array
    {
        $team = $this->division(Organization::factory()->create(), 'Divisi Database');
        $lead = $this->member($team, 'team-lead', ['name' => 'Budi Santoso']);
        $dimas = $this->member($team, 'engineer-staff', ['name' => 'Dimas Akbar']);
        $this->activeTicketFor($dimas, ['team_group_id' => $team->id]);

        return [$team, $lead, $dimas];
    }

    public function test_team_lead_lists_own_division_with_load_and_status(): void
    {
        [$team, $lead, $dimas] = $this->setupTeam();
        $this->division(Organization::factory()->create(), 'Divisi Lain');
        UserUnavailability::create(['user_id' => $dimas->id, 'until_date' => '2026-12-04', 'reason' => 'Cuti', 'note' => 'Keluarga']);
        Sanctum::actingAs($lead);

        $res = $this->getJson('/api/portal/availability')->assertOk();

        $this->assertCount(1, $res->json('data'));
        $this->assertSame('Divisi Database', $res->json('data.0.name'));
        $rows = collect($res->json('data.0.members'))->keyBy('name');
        $this->assertSame(1, $rows['Dimas Akbar']['active_count']);
        $this->assertFalse($rows['Dimas Akbar']['available']);
        $this->assertSame('Cuti s.d. 4 Des', $rows['Dimas Akbar']['status']);
        $this->assertSame('2026-12-04', $rows['Dimas Akbar']['unavailable_until']);
        $this->assertSame('Cuti', $rows['Dimas Akbar']['unavailable_reason']);
        $this->assertSame('Keluarga', $rows['Dimas Akbar']['unavailable_note']);
        $this->assertTrue($rows['Budi Santoso']['available']);
        $this->assertNull($rows['Budi Santoso']['unavailable_until']);
    }

    public function test_engineer_gets_no_divisions_superadmin_gets_all_active_and_customer_is_refused(): void
    {
        [$team, , $dimas] = $this->setupTeam();
        $this->division(Organization::factory()->create(), 'Divisi Lain');

        Sanctum::actingAs($dimas);
        $this->getJson('/api/portal/availability')->assertOk()->assertExactJson(['data' => []]);

        $this->actingAsRole('superadmin');
        $names = collect($this->getJson('/api/portal/availability')->assertOk()->json('data'))->pluck('name');
        $this->assertTrue($names->contains('Divisi Database'));
        $this->assertTrue($names->contains('Divisi Lain'));

        $this->actingAsRole('custstaff');
        $this->getJson('/api/portal/availability')->assertForbidden();
    }

    public function test_team_lead_marks_member_away_and_a_new_mark_replaces_the_old_one(): void
    {
        [$team, $lead, $dimas] = $this->setupTeam();
        Sanctum::actingAs($lead);

        $this->postJson("/api/portal/availability/{$dimas->id}", [
            'team_group_id' => $team->id, 'until' => '2026-12-04', 'reason' => 'Cuti', 'note' => 'Keluarga',
        ])->assertCreated();
        $this->postJson("/api/portal/availability/{$dimas->id}", [
            'team_group_id' => $team->id, 'until' => '2026-12-06', 'reason' => 'Sakit',
        ])->assertCreated();

        $active = UserUnavailability::where('user_id', $dimas->id)->activeAt()->get();
        $this->assertCount(1, $active);
        $this->assertSame('Sakit', $active[0]->reason);
        $this->assertSame($lead->id, (int) $active[0]->created_by);
        $this->assertSame(2, UserUnavailability::where('user_id', $dimas->id)->count());
    }

    public function test_validation_of_date_and_reason(): void
    {
        [$team, $lead, $dimas] = $this->setupTeam();
        Sanctum::actingAs($lead);
        $url = "/api/portal/availability/{$dimas->id}";

        $this->postJson($url, ['team_group_id' => $team->id, 'until' => '2026-11-30', 'reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonValidationErrors('until');
        $this->postJson($url, ['team_group_id' => $team->id, 'until' => '2027-12-02', 'reason' => 'Cuti'])
            ->assertStatus(422)->assertJsonValidationErrors('until');
        $this->postJson($url, ['team_group_id' => $team->id, 'until' => '2026-12-01', 'reason' => 'Liburan'])
            ->assertStatus(422)->assertJsonValidationErrors('reason');
        // Hari ini (WIB) boleh.
        $this->postJson($url, ['team_group_id' => $team->id, 'until' => '2026-12-01', 'reason' => 'Sakit'])->assertCreated();
    }

    public function test_only_lead_of_that_division_and_only_for_its_members(): void
    {
        [$team, $lead, $dimas] = $this->setupTeam();
        $other = $this->division(Organization::factory()->create(), 'Divisi Lain');
        $otherLead = $this->member($other, 'team-lead');
        $outsider = $this->member($other);
        $payload = ['team_group_id' => $team->id, 'until' => '2026-12-04', 'reason' => 'Cuti'];

        Sanctum::actingAs($otherLead);
        $this->postJson("/api/portal/availability/{$dimas->id}", $payload)->assertForbidden()->assertJsonPath('message', self::FORBIDDEN);

        Sanctum::actingAs($dimas);
        $this->postJson("/api/portal/availability/{$dimas->id}", $payload)->assertForbidden();

        Sanctum::actingAs($lead);
        $this->postJson("/api/portal/availability/{$outsider->id}", $payload)->assertForbidden();

        $this->actingAsRole('superadmin');
        $this->postJson("/api/portal/availability/{$dimas->id}", $payload)->assertCreated();
        $this->postJson("/api/portal/availability/{$outsider->id}", $payload)->assertForbidden();

        $this->assertSame(1, UserUnavailability::count());
    }

    public function test_mark_available_again_ends_the_period(): void
    {
        [$team, $lead, $dimas] = $this->setupTeam();
        UserUnavailability::create(['user_id' => $dimas->id, 'until_date' => '2026-12-04', 'reason' => 'Cuti']);
        Sanctum::actingAs($lead);

        $this->deleteJson("/api/portal/availability/{$dimas->id}?team_group_id={$team->id}")->assertOk();

        $row = UserUnavailability::firstOrFail();
        $this->assertNotNull($row->ended_at);
        $this->assertSame($lead->id, (int) $row->ended_by);
        $this->assertSame(0, UserUnavailability::activeAt()->count());
    }

    public function test_me_exposes_is_team_lead(): void
    {
        [, $lead, $dimas] = $this->setupTeam();

        Sanctum::actingAs($lead);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.is_team_lead', true);

        Sanctum::actingAs($dimas);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.is_team_lead', false);
    }
}
