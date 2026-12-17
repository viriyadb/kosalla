<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Project;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Notifications\TicketCreatedNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Proyek di tiket baru + antrean PM (fitur 12). */
class ProjectTicketTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    private function scenario(): array
    {
        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org, 'Divisi Database');
        $lead = $this->member($db, 'team-lead');
        $sari = $this->member($db);
        $item = $this->productFor($org, $db);
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']);
        $withPm = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $pm->id, 'is_active' => true]);
        // Dua divisi: proyek satu divisi + produk divisi itu kini langsung ke divisi (PmSingleDivisionTest).
        $withPm->teamGroups()->sync([$db->id, $this->division($org, 'Divisi Aplikasi')->id]);
        $noPm = Project::create(['organization_id' => $org->id, 'name' => 'Upgrade Server Cabang', 'is_active' => true]);
        $noPm->teamGroups()->sync([$db->id]);
        $cust = $this->customer($org, $location);

        return compact('org', 'db', 'lead', 'sari', 'item', 'pm', 'withPm', 'noPm', 'cust');
    }

    private function create(array $payload): Ticket
    {
        $id = $this->postJson('/api/portal/tickets', $payload)->assertCreated()->json('data.id');

        return Ticket::findOrFail($id);
    }

    public function test_customer_lists_active_projects_of_own_org_with_pm_name(): void
    {
        $s = $this->scenario();
        Project::create(['organization_id' => $s['org']->id, 'name' => 'Lama', 'is_active' => false]);
        Project::create(['organization_id' => Organization::factory()->create()->id, 'name' => 'Org Lain', 'is_active' => true]);
        Sanctum::actingAs($s['cust']);

        $rows = $this->getJson('/api/portal/projects')->assertOk()->json('data');

        $this->assertSame(['Migrasi Data Gudang', 'Upgrade Server Cabang'], array_column($rows, 'name'));
        $this->assertSame('Rina Kartika', $rows[0]['pm_name']);
        $this->assertNull($rows[1]['pm_name']);
    }

    public function test_project_with_pm_goes_to_pm_queue_without_division_or_pic(): void
    {
        $s = $this->scenario();
        Sanctum::actingAs($s['cust']);

        $t = $this->create($this->ticketPayload($s['item'], ['project_id' => $s['withPm']->id]));

        $this->assertSame($s['withPm']->id, (int) $t->project_id);
        $this->assertSame('Migrasi Data Gudang', $t->project);
        $this->assertNull($t->team_group_id);
        $this->assertNull($t->assigned_to);
        $this->assertSame([TicketEvent::CREATED, TicketEvent::PM_QUEUED], $t->events()->pluck('type')->all());
        $queued = $t->events()->where('type', TicketEvent::PM_QUEUED)->firstOrFail();
        $this->assertSame($s['pm']->id, (int) $queued->to_user_id);

        // Sisi Viriya hanya PM; Team Lead / anggota divisi tidak.
        Notification::assertSentTo($s['pm'], TicketCreatedNotification::class);
        Notification::assertNotSentTo($s['lead'], TicketCreatedNotification::class);
        Notification::assertNotSentTo($s['sari'], TicketCreatedNotification::class);
        Notification::assertSentTo($s['cust'], TicketCreatedNotification::class);
    }

    public function test_project_without_pm_uses_product_division(): void
    {
        $s = $this->scenario();
        Sanctum::actingAs($s['cust']);

        $t = $this->create($this->ticketPayload($s['item'], ['project_id' => $s['noPm']->id]));

        $this->assertSame($s['db']->id, (int) $t->team_group_id);
        $this->assertNotNull($t->assigned_to);
        $this->assertSame([TicketEvent::CREATED, TicketEvent::DISTRIBUTED, TicketEvent::PIC_AUTO], $t->events()->pluck('type')->all());
    }

    public function test_inactive_pm_is_skipped_and_ticket_goes_through_product_division(): void
    {
        $s = $this->scenario();
        $s['pm']->forceFill(['deactivated_at' => now()])->save();
        Sanctum::actingAs($s['cust']);

        $t = $this->create($this->ticketPayload($s['item'], ['project_id' => $s['withPm']->id]));

        $this->assertSame($s['db']->id, (int) $t->team_group_id);
        $this->assertNotNull($t->assigned_to);
        $this->assertSame([TicketEvent::CREATED, TicketEvent::DISTRIBUTED, TicketEvent::PIC_AUTO], $t->events()->pluck('type')->all());
        $this->assertStringStartsWith('PM proyek Migrasi Data Gudang nonaktif', (string) $t->events()->where('type', TicketEvent::DISTRIBUTED)->value('note'));
        Notification::assertNotSentTo($s['pm'], TicketCreatedNotification::class);
    }

    public function test_project_of_other_org_or_inactive_is_rejected(): void
    {
        $s = $this->scenario();
        $foreign = Project::create(['organization_id' => Organization::factory()->create()->id, 'name' => 'X', 'is_active' => true]);
        $s['noPm']->update(['is_active' => false]);
        Sanctum::actingAs($s['cust']);

        $this->postJson('/api/portal/tickets', $this->ticketPayload($s['item'], ['project_id' => $foreign->id]))
            ->assertStatus(422)->assertJsonValidationErrors('project_id');
        $this->postJson('/api/portal/tickets', $this->ticketPayload($s['item'], ['project_id' => $s['noPm']->id]))
            ->assertStatus(422)->assertJsonValidationErrors('project_id');
        $this->assertSame(0, Ticket::count());
    }

    public function test_history_for_staff_and_customer(): void
    {
        $s = $this->scenario();
        Sanctum::actingAs($s['cust']);
        $t = $this->create($this->ticketPayload($s['item'], ['project_id' => $s['withPm']->id]));

        $customer = $this->getJson("/api/portal/tickets/{$t->id}/history")->assertOk()->json('data');
        $this->assertSame('Tiket diterima tim Viriya', $customer[1]['title']);

        $this->actingAsRole('superadmin');
        $staff = $this->getJson("/api/portal/tickets/{$t->id}/history")->assertOk()->json('data');
        $this->assertSame('Masuk antrean Distribusi Tiket', $staff[1]['title']);
        $this->assertSame('PM: Rina Kartika', $staff[1]['detail']);
    }
}
