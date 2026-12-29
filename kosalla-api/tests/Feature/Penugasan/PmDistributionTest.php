<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Project;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketAssignedNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Distribusi Tiket oleh PM (fitur 12). */
class PmDistributionTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org, 'Divisi Database');
        $appDiv = $this->division($org, 'Divisi Aplikasi');
        $other = $this->division($org, 'Divisi Jaringan');
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari Wulandari']);
        $this->member($appDiv);
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']); // PM tanpa tim
        $project = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $pm->id, 'is_active' => true]);
        $project->teamGroups()->sync([$db->id, $appDiv->id]);
        $item = $this->productFor($org, $db);
        $cust = $this->customer($org, $location);

        Sanctum::actingAs($cust);
        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($item, ['project_id' => $project->id]))->assertCreated()->json('data.id');

        $this->s = compact('org', 'db', 'appDiv', 'other', 'sari', 'pm', 'project', 'item', 'cust') + ['ticket' => Ticket::findOrFail($id)];
    }

    private function distribute(int $teamId)
    {
        return $this->postJson("/api/portal/tickets/{$this->s['ticket']->id}/distribute", ['team_group_id' => $teamId]);
    }

    public function test_queue_lists_only_tickets_of_my_projects_with_project_divisions(): void
    {
        $otherPm = $this->userWithRole('viriyastaff');
        $p2 = Project::create(['organization_id' => $this->s['org']->id, 'name' => 'Lain', 'pm_user_id' => $otherPm->id, 'is_active' => true]);
        $p2->teamGroups()->sync([$this->s['db']->id]);
        Ticket::factory()->create(['organization_id' => $this->s['org']->id, 'project_id' => $p2->id, 'status' => 'open']);
        Sanctum::actingAs($this->s['pm']);

        $res = $this->getJson('/api/portal/distribution')->assertOk();

        $this->assertSame([$this->s['ticket']->id], array_column($res->json('data.waiting'), 'id'));
        $row = $res->json('data.waiting.0');
        $this->assertSame('Migrasi Data Gudang', $row['project']);
        $this->assertSame(['Divisi Aplikasi', 'Divisi Database'], array_column($row['team_groups'], 'name'));
        $this->assertSame([], $res->json('data.done_today'));
        $this->assertSame(1, $res->json('data.project_count'));
    }

    public function test_pm_distributes_then_pic_is_picked_and_emailed(): void
    {
        Sanctum::actingAs($this->s['pm']);

        $this->distribute($this->s['db']->id)->assertOk()->assertJsonPath('data.pic.name', 'Sari Wulandari');

        $t = $this->s['ticket']->fresh();
        $this->assertSame($this->s['db']->id, (int) $t->team_group_id);
        $this->assertSame($this->s['sari']->id, (int) $t->assigned_to);
        $ev = $t->events()->where('type', TicketEvent::DISTRIBUTED)->firstOrFail();
        $this->assertSame($this->s['pm']->id, (int) $ev->actor_id);
        $this->assertSame('Dipilih PM dari 2 divisi proyek', $ev->note);
        $this->assertSame(TicketEvent::PIC_AUTO, $t->events()->pluck('type')->last());
        Notification::assertSentTo($this->s['sari'], TicketAssignedNotification::class);

        $done = $this->getJson('/api/portal/distribution')->assertOk()->json('data');
        $this->assertSame([], $done['waiting']);
        $this->assertSame('Divisi Database', $done['done_today'][0]['team']);
        $this->assertSame('Sari Wulandari', $done['done_today'][0]['pic']);
        // Revisi T13: tabel "hari ini" menampilkan subjek.
        $this->assertSame($this->s['ticket']->subject, $done['done_today'][0]['subject']);
    }

    public function test_division_outside_project_and_twice_are_rejected(): void
    {
        Sanctum::actingAs($this->s['pm']);

        $this->distribute($this->s['other']->id)->assertStatus(422)->assertJsonPath('message', 'Divisi harus salah satu divisi proyek ini.');
        $this->distribute($this->s['db']->id)->assertOk();
        $this->distribute($this->s['appDiv']->id)->assertStatus(422)->assertJsonPath('message', 'Tiket ini sudah didistribusikan.');
    }

    public function test_only_the_pm_of_the_project(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->distribute($this->s['db']->id)->assertForbidden();

        Sanctum::actingAs($this->s['cust']);
        $this->distribute($this->s['db']->id)->assertForbidden();

        $this->assertNull($this->s['ticket']->fresh()->team_group_id);
    }

    public function test_pm_without_team_can_open_the_ticket_and_me_has_is_pm(): void
    {
        Sanctum::actingAs($this->s['pm']);
        $this->getJson("/api/portal/tickets/{$this->s['ticket']->id}")->assertOk();
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.is_pm', true);

        $this->actingAsRole('viriyastaff');
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.is_pm', false);
    }

    public function test_riwayat_distribusi_menurut_rentang_hari(): void
    {
        Sanctum::actingAs($this->s['pm']);
        $this->distribute($this->s['db']->id)->assertOk();
        $ev = $this->s['ticket']->events()->where('type', TicketEvent::DISTRIBUTED)->firstOrFail();
        TicketEvent::whereKey($ev->id)->update(['created_at' => now()->subDays(5)]);

        $today = $this->getJson('/api/portal/distribution')->assertOk()->json('data');
        $this->assertSame([], $today['done']);

        $week = $this->getJson('/api/portal/distribution?done_days=7')->assertOk()->json('data');
        $this->assertSame([], $week['done_today']);
        $row = $week['done'][0];
        $this->assertSame($this->s['ticket']->id, $row['ticket_id']);
        $this->assertSame('Migrasi Data Gudang', $row['project']);
        $this->assertSame($this->s['org']->name, $row['organization']);
        $this->assertSame($this->s['ticket']->priority, $row['priority']);
        $this->assertNotNull($row['distributed_at']);

        $this->getJson('/api/portal/distribution?done_days=400')->assertStatus(422);
    }
}
