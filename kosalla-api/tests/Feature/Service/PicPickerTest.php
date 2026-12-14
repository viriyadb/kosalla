<?php

namespace Tests\Feature\Service;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Services\Assignment\AlwaysAvailable;
use App\Services\Assignment\AvailabilityChecker;
use App\Services\Assignment\PicPicker;
use Carbon\CarbonInterface;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

class PicPickerTest extends ApiTestCase
{
    use PenugasanFixtures;

    private function picker(): PicPicker
    {
        return app(PicPicker::class);
    }

    private function receivedAt($user, $when): void
    {
        $t = Ticket::factory()->create();
        TicketEvent::record($t, TicketEvent::PIC_AUTO, ['to_user_id' => $user->id, 'created_at' => $when]);
    }

    public function test_always_available_checker_marks_nobody(): void
    {
        $this->assertSame([], (new AlwaysAvailable())->unavailable([1, 2], now()));
    }

    public function test_member_wins_over_a_lighter_team_lead(): void
    {
        // Revisi B10: Team Lead hanya cadangan, walau bebannya lebih ringan.
        $team = $this->division(Organization::factory()->create());
        $lead = $this->member($team, 'team-lead');
        $busy = $this->member($team);
        $this->activeTicketFor($busy);
        $this->activeTicketFor($busy);
        $this->activeTicketFor($lead);

        $r = $this->picker()->pick($team->id);

        $this->assertSame($busy->id, $r->user->id);
        $this->assertSame('Satu-satunya anggota yang tersedia selain Team Lead (Team Lead hanya cadangan).', $r->note);
        $byId = collect($r->candidates)->keyBy('user_id');
        $this->assertSame('Terpilih', $byId[$busy->id]['result']);
        $this->assertTrue($byId[$lead->id]['is_lead']);
        $this->assertSame('Team Lead (cadangan)', $byId[$lead->id]['result']);
    }

    public function test_load_counts_all_divisions_and_ignores_closed(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $other = $this->division($org, 'Divisi Lain');
        $a = $this->member($team);
        $b = $this->member($team);
        // a: 1 tiket aktif di divisi lain (dihitung) ; b: 3 tiket closed (tidak dihitung)
        $this->activeTicketFor($a, ['team_group_id' => $other->id]);
        foreach (range(1, 3) as $i) {
            $this->activeTicketFor($b, ['status' => 'closed']);
        }

        $r = $this->picker()->pick($team->id);

        $this->assertSame($b->id, $r->user->id);
    }

    public function test_tie_goes_to_longest_without_ticket_and_never_counts_as_longest(): void
    {
        $team = $this->division(Organization::factory()->create());
        $recent = $this->member($team);
        $old = $this->member($team);
        $this->receivedAt($recent, now()->subDay());
        $this->receivedAt($old, now()->subDays(3));

        $r = $this->picker()->pick($team->id);
        $this->assertSame($old->id, $r->user->id);
        $this->assertSame('Tiket aktif paling sedikit (0), seri dengan 1 orang lain; paling lama tidak dapat tiket.', $r->note);
        $byId = collect($r->candidates)->keyBy('user_id');
        $this->assertSame('Seri, lebih baru dapat tiket', $byId[$recent->id]['result']);

        $never = $this->member($team);
        $this->assertSame($never->id, $this->picker()->pick($team->id)->user->id);
    }

    public function test_full_tie_goes_to_lowest_user_id(): void
    {
        $team = $this->division(Organization::factory()->create());
        $first = $this->member($team);
        $second = $this->member($team);

        $r = $this->picker()->pick($team->id);

        $this->assertSame(min($first->id, $second->id), $r->user->id);
        $this->assertSame('Tiket aktif paling sedikit (0), seri dengan 1 orang lain; sama-sama belum pernah dapat tiket, dipilih urutan akun.', $r->note);
    }

    public function test_inactive_members_and_customers_are_never_candidates(): void
    {
        $org = Organization::factory()->create();
        $team = $this->division($org);
        $this->member($team, 'engineer-staff', [], false); // nonaktif
        $cust = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $team->users()->attach($cust->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $real = $this->member($team, 'engineer-staff');
        $this->activeTicketFor($real);

        $r = $this->picker()->pick($team->id);

        $this->assertSame($real->id, $r->user->id);
        $this->assertCount(1, $r->candidates);
        $this->assertSame('Satu-satunya anggota yang tersedia di divisi ini.', $r->note);
    }

    public function test_unavailable_members_are_skipped_with_their_status(): void
    {
        $team = $this->division(Organization::factory()->create());
        $onLeave = $this->member($team);
        $busy = $this->member($team);
        $this->activeTicketFor($busy);
        app()->instance(AvailabilityChecker::class, new class($onLeave->id) implements AvailabilityChecker {
            public function __construct(private int $id) {}
            public function unavailable(array $userIds, CarbonInterface $at): array
            {
                return in_array($this->id, $userIds, true) ? [$this->id => 'Cuti s.d. 28 Nov'] : [];
            }
        });

        $r = $this->picker()->pick($team->id);

        $this->assertSame($busy->id, $r->user->id);
        $byId = collect($r->candidates)->keyBy('user_id');
        $this->assertFalse($byId[$onLeave->id]['available']);
        $this->assertSame('Cuti s.d. 28 Nov', $byId[$onLeave->id]['status']);
        $this->assertSame('Tidak tersedia', $byId[$onLeave->id]['result']);
        $this->assertSame('Tersedia', $byId[$busy->id]['status']);
    }

    public function test_no_candidate_returns_null_user_with_waiting_note(): void
    {
        $team = $this->division(Organization::factory()->create());

        $r = $this->picker()->pick($team->id);

        $this->assertNull($r->user);
        $this->assertSame([], $r->candidates);
        $this->assertSame('Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit.', $r->note);
    }
}
