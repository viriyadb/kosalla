<?php

namespace Tests\Feature\Penugasan;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use App\Services\NotificationRecipientService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** Role CEO (fitur 15): viriyastaff dengan is_ceo melihat dan membalas semua tiket. */
class CeoRoleTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    private function ceo(array $attrs = []): User
    {
        // Akun staf selalu punya organisasi (organisasi Viriya).
        $viriya = Organization::factory()->create(['name' => 'Viriya']);

        return $this->userWithRole('viriyastaff', array_merge(['name' => 'Bambang Wijaya', 'is_ceo' => true, 'organization_id' => $viriya->id], $attrs));
    }

    public function test_ceo_without_team_sees_and_opens_tickets_of_all_organisations(): void
    {
        $a = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $b = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        Sanctum::actingAs($this->ceo());

        $res = $this->getJson('/api/portal/tickets')->assertOk();
        $this->assertEqualsCanonicalizing([$a->id, $b->id], array_column($res->json('data'), 'id'));
        $this->getJson("/api/portal/tickets/{$a->id}")->assertOk();
        $this->getJson("/api/portal/tickets/{$b->id}/history")->assertOk();
    }

    public function test_ceo_replies_publicly_and_internally_as_viriya(): void
    {
        $ticket = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $ceo = $this->ceo();
        Sanctum::actingAs($ceo);

        // Label VIRIYA di FE diturunkan dari role pengirim (viriyastaff).
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'Kami pantau.'])
            ->assertCreated()->assertJsonPath('is_internal', false)->assertJsonPath('user_id', $ceo->id);
        $this->getJson("/api/tickets/{$ticket->id}/comments")->assertOk()->assertJsonPath('comments.0.user.master_role', 'viriyastaff');
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'Prioritaskan.', 'is_internal' => true])
            ->assertCreated()->assertJsonPath('is_internal', true);
    }

    public function test_ceo_cannot_close_or_change_pic_of_someone_elses_ticket(): void
    {
        [$org] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db);
        $budi = $this->member($db);
        $ticket = $this->activeTicketFor($sari, ['organization_id' => $org->id, 'team_group_id' => $db->id]);
        Sanctum::actingAs($this->ceo());

        $this->patchJson("/api/tickets/{$ticket->id}/status", ['status' => 'closed'])->assertForbidden();
        $this->patchJson("/api/portal/tickets/{$ticket->id}/pic", ['user_id' => $budi->id, 'reason' => \App\Services\Assignment\TicketAssignmentService::CHANGE_REASONS[0]])->assertForbidden();
    }

    public function test_ceo_is_never_an_automatic_pic(): void
    {
        [$org] = $this->orgWithContract();
        $db = $this->division($org);
        $ceo = $this->ceo();
        $db->users()->attach($ceo->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari']);

        $ids = array_column(app(PicPicker::class)->candidates($db->id), 'user_id');

        $this->assertSame([$sari->id], $ids);
    }

    public function test_ceo_receives_ticket_emails_of_every_organisation(): void
    {
        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org);
        $sari = $this->member($db);
        $ceo = $this->ceo();
        $cust = $this->customer($org, $location);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'assigned_to' => $sari->id, 'team_group_id' => $db->id]);
        $svc = app(NotificationRecipientService::class);

        $this->assertContains($ceo->id, $svc->getRecipientsForTicket($ticket)->pluck('id')->all());
        $this->assertContains($ceo->id, $svc->getRecipientsForTicket($ticket, false)->pluck('id')->all());
        $this->assertContains($ceo->id, $svc->newTicketRecipients($ticket, $cust)->pluck('id')->all());
    }

    public function test_admin_sets_ceo_flag_only_for_viriya_staff(): void
    {
        $org = Organization::factory()->create();
        $staffRole = $this->userWithRole('viriyastaff')->master_role_id;
        $custRole = $this->userWithRole('custstaff')->master_role_id;
        $this->actingAsRole('superadmin');

        $staff = $this->userWithRole('viriyastaff', ['organization_id' => $org->id]);
        $this->putJson("/api/admin/users/{$staff->id}", ['is_ceo' => true])->assertOk()->assertJsonPath('is_ceo', true);
        $this->assertTrue((bool) $staff->fresh()->is_ceo);

        // Pindah ke role customer → penanda CEO ikut lepas.
        $this->putJson("/api/admin/users/{$staff->id}", ['master_role_id' => $custRole, 'is_ceo' => true])->assertOk()->assertJsonPath('is_ceo', false);

        $res = $this->postJson('/api/admin/users', [
            'name' => 'Bambang', 'email' => 'ceo@uji.test', 'password' => 'Rahasia123!',
            'organization_id' => $org->id, 'master_role_id' => $staffRole, 'is_ceo' => true,
        ])->assertCreated();
        $this->assertTrue((bool) User::findOrFail($res->json('id'))->is_ceo);
    }

    public function test_auth_me_reports_is_ceo(): void
    {
        Sanctum::actingAs($this->ceo());

        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.is_ceo', true);
    }
}
