<?php

namespace Tests\Feature\Account;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Services\Assignment\PicPicker;
use App\Services\NotificationRecipientService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use App\Models\Project;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Nonaktifkan akun (fitur 17 fase 2). */
class DeactivateAccountTest extends ApiTestCase
{
    use PenugasanFixtures;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        $this->admin = $this->userWithRole('superadmin', ['name' => 'Admin Viriya']);
    }

    private function deactivate(User $user, ?string $reason = 'Sudah keluar per 30 Nov')
    {
        Sanctum::actingAs($this->admin);

        return $this->postJson("/api/admin/users/{$user->id}/deactivate", $reason === null ? [] : ['reason' => $reason]);
    }

    private function login(User $user)
    {
        return $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'Rahasia123!']);
    }

    private function customerWithPassword(): User
    {
        $org = Organization::factory()->create();

        return $this->userWithRole('custstaff', ['organization_id' => $org->id, 'password' => Hash::make('Rahasia123!')]);
    }

    public function test_admin_deactivates_with_reason_and_user_can_no_longer_log_in(): void
    {
        $cust = $this->customerWithPassword();
        $this->login($cust)->assertOk();

        $this->deactivate($cust)->assertOk()
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.deactivation_reason', 'Sudah keluar per 30 Nov');

        $fresh = $cust->fresh();
        $this->assertNotNull($fresh->deactivated_at);
        $this->assertSame($this->admin->id, (int) $fresh->deactivated_by);
        // Revisi T15: token tidak dihapus saat nonaktif (ditolak Sanctum), supaya
        // sesi yang masih terbuka bisa diberi tahu "akun dinonaktifkan".

        $this->app['auth']->forgetGuards();
        $this->login($cust)->assertStatus(403)->assertJsonPath('message', 'Akun Anda dinonaktifkan. Hubungi admin Viriya.');
    }

    public function test_wrong_password_on_inactive_account_still_says_invalid_credentials(): void
    {
        $cust = $this->customerWithPassword();
        $this->deactivate($cust)->assertOk();
        $this->app['auth']->forgetGuards();

        $this->postJson('/api/auth/login', ['email' => $cust->email, 'password' => 'salah'])->assertStatus(422);
    }

    public function test_old_token_stops_working_immediately(): void
    {
        $cust = $this->customerWithPassword();
        $token = $cust->createToken('api')->plainTextToken;

        $this->deactivate($cust)->assertOk();
        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', "Bearer {$token}")->getJson('/api/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('code', 'account_inactive')
            ->assertJsonPath('message', 'Akun Anda dinonaktifkan. Hubungi admin Viriya.');
    }

    public function test_reactivation_does_not_revive_old_sessions(): void
    {
        $cust = $this->customerWithPassword();
        $token = $cust->createToken('api')->plainTextToken;
        $this->deactivate($cust)->assertOk();
        $this->postJson("/api/admin/users/{$cust->id}/activate")->assertOk();
        $this->app['auth']->forgetGuards();

        $this->assertSame(0, $cust->fresh()->tokens()->count());
        $this->withHeader('Authorization', "Bearer {$token}")->getJson('/api/auth/me')
            ->assertStatus(401)
            ->assertJsonMissingPath('code');
    }

    public function test_unknown_token_gets_the_plain_session_message(): void
    {
        $this->withHeader('Authorization', 'Bearer 999|tidakada')->getJson('/api/auth/me')
            ->assertStatus(401)
            ->assertJsonMissingPath('code');
    }

    public function test_inactive_user_with_a_live_session_is_rejected(): void
    {
        $cust = $this->customerWithPassword();
        $cust->forceFill(['deactivated_at' => now()])->save();
        Sanctum::actingAs($cust);

        $this->getJson('/api/auth/me')->assertStatus(401)->assertJsonPath('message', 'Akun Anda dinonaktifkan. Hubungi admin Viriya.');
    }

    public function test_reason_is_required(): void
    {
        $this->deactivate($this->customerWithPassword(), null)->assertStatus(422)->assertJsonValidationErrors('reason');
    }

    public function test_cannot_deactivate_self(): void
    {
        // Yang menonaktifkan selalu superadmin aktif, jadi larangan ini juga
        // menjamin selalu tersisa minimal satu superadmin aktif.
        $this->deactivate($this->admin)->assertStatus(422)->assertJsonPath('message', 'Tidak bisa menonaktifkan akun sendiri.');
        $this->assertTrue($this->admin->fresh()->isActive());
    }

    public function test_staff_holding_active_tickets_must_hand_them_over_first(): void
    {
        $staff = $this->userWithRole('viriyastaff');
        $this->activeTicketFor($staff);
        $this->activeTicketFor($staff);
        $this->activeTicketFor($staff, ['status' => 'closed']);

        $this->deactivate($staff)->assertStatus(422)
            ->assertJsonPath('message', 'Masih memegang 2 tiket aktif. Alihkan dulu lewat Ketersediaan PIC.');
        $this->assertTrue($staff->fresh()->isActive());
    }

    public function test_project_pm_must_be_replaced_first(): void
    {
        $pm = $this->userWithRole('viriyastaff');
        $org = Organization::factory()->create();
        $active = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $pm->id, 'is_active' => true]);
        $old = Project::create(['organization_id' => $org->id, 'name' => 'Proyek Lama', 'pm_user_id' => $pm->id, 'is_active' => false]);
        // Tiket yang masih menunggu di antrean Distribusi (proyek nonaktif tetap dihitung).
        Ticket::factory()->create(['organization_id' => $org->id, 'project_id' => $old->id, 'team_group_id' => null, 'assigned_to' => null, 'status' => 'open']);
        Ticket::factory()->create(['organization_id' => $org->id, 'project_id' => $old->id, 'team_group_id' => null, 'assigned_to' => null, 'status' => 'closed']);

        $this->deactivate($pm)->assertStatus(422)
            ->assertJsonPath('message', 'Masih menjadi PM proyek Migrasi Data Gudang, Proyek Lama (1 tiket menunggu distribusi). Ganti PM dulu di Admin → Projects.');
        $this->assertTrue($pm->fresh()->isActive());

        $active->update(['pm_user_id' => null]);
        $old->update(['pm_user_id' => null]);
        $this->deactivate($pm)->assertOk();
    }

    public function test_activate_restores_login(): void
    {
        $cust = $this->customerWithPassword();
        $this->deactivate($cust)->assertOk();

        $this->postJson("/api/admin/users/{$cust->id}/activate")->assertOk()->assertJsonPath('data.is_active', true);

        $this->assertNull($cust->fresh()->deactivation_reason);
        $this->app['auth']->forgetGuards();
        $this->login($cust)->assertOk();
    }

    public function test_only_superadmin_may_deactivate(): void
    {
        $staff = $this->userWithRole('viriyastaff');
        $cust = $this->customerWithPassword();
        Sanctum::actingAs($staff);

        $this->postJson("/api/admin/users/{$cust->id}/deactivate", ['reason' => 'x'])->assertForbidden();
    }

    public function test_inactive_staff_is_never_picked_mentioned_or_emailed(): void
    {
        [$org, $location] = $this->orgWithContract();
        $db = $this->division($org);
        $gone = $this->member($db, 'engineer-staff', ['name' => 'Andi Keluar']);
        $sari = $this->member($db, 'engineer-staff', ['name' => 'Sari']);
        $gone->forceFill(['deactivated_at' => now()])->save();
        $cust = $this->customer($org, $location);
        $ticket = Ticket::factory()->create(['organization_id' => $org->id, 'assigned_to' => $sari->id, 'team_group_id' => $db->id, 'created_by' => $cust->id]);

        $this->assertSame([$sari->id], array_column(app(PicPicker::class)->candidates($db->id), 'user_id'));

        Sanctum::actingAs($sari);
        $names = array_column($this->getJson("/api/portal/tickets/{$ticket->id}/mention-candidates")->assertOk()->json('data'), 'name');
        $this->assertNotContains('Andi Keluar', $names);
        $this->postJson("/api/tickets/{$ticket->id}/comments", ['body' => 'cek', 'is_internal' => true, 'mention_ids' => [$gone->id]])
            ->assertCreated()->assertJsonPath('mentions', []);

        $ids = app(NotificationRecipientService::class)->getRecipientsForTicket($ticket)->pluck('id')->all();
        $this->assertNotContains($gone->id, $ids);
        $this->assertNull($gone->fresh()->routeNotificationFor('mail'));
        $this->assertSame($sari->email, $sari->routeNotificationFor('mail'));
    }

    public function test_delete_is_refused_when_the_account_has_ticket_history(): void
    {
        $cust = $this->customerWithPassword();
        Ticket::factory()->create(['organization_id' => $cust->organization_id, 'created_by' => $cust->id]);
        $replier = $this->userWithRole('viriyastaff');
        TicketComment::create(['ticket_id' => Ticket::first()->id, 'user_id' => $replier->id, 'body' => 'x']);
        $clean = $this->customerWithPassword();
        Sanctum::actingAs($this->admin);

        $this->deleteJson("/api/admin/users/{$cust->id}")->assertStatus(422)->assertJsonPath('message', 'Akun ini punya jejak tiket. Nonaktifkan saja.');
        $this->deleteJson("/api/admin/users/{$replier->id}")->assertStatus(422);
        $this->deleteJson("/api/admin/users/{$clean->id}")->assertOk();
        $this->assertNull(User::find($clean->id));
    }

    public function test_admin_user_list_shows_active_state(): void
    {
        $cust = $this->customerWithPassword();
        $cust->forceFill(['deactivated_at' => now(), 'deactivation_reason' => 'Keluar'])->save();
        Sanctum::actingAs($this->admin);

        $rows = collect($this->getJson('/api/admin/users')->assertOk()->json('data'))->keyBy('id');

        $this->assertFalse($rows[$cust->id]['is_active']);
        $this->assertSame('Keluar', $rows[$cust->id]['deactivation_reason']);
        $this->assertTrue($rows[$this->admin->id]['is_active']);
    }

    // --- B7 (revisi pasca-E2E): customer yang masih punya tiket terbuka ---

    /** Customer + 2 tiket terbuka + 1 tiket closed, rekan satu org, customer org lain. */
    private function b7Scene(): array
    {
        $cust = $this->customerWithPassword();
        $cust->forceFill(['name' => 'Customer Uji'])->save();
        $budi = $this->userWithRole('custstaff', ['organization_id' => $cust->organization_id, 'name' => 'Budi Santoso']);
        $open = collect([1, 2])->map(fn () => Ticket::factory()->create(['organization_id' => $cust->organization_id, 'created_by' => $cust->id, 'status' => 'open']));
        Ticket::factory()->create(['organization_id' => $cust->organization_id, 'created_by' => $cust->id, 'status' => 'closed']);

        return [$cust, $budi, $open];
    }

    public function test_open_tickets_endpoint_lists_count_and_colleagues(): void
    {
        [$cust, $budi] = $this->b7Scene();
        $this->userWithRole('custstaff', ['organization_id' => $cust->organization_id, 'deactivated_at' => now()]);
        Sanctum::actingAs($this->admin);

        $res = $this->getJson("/api/admin/users/{$cust->id}/open-tickets")->assertOk()->json('data');
        $this->assertSame(2, $res['count']);
        $this->assertSame([$budi->id], array_column($res['colleagues'], 'id'));
    }

    public function test_customer_with_open_tickets_needs_a_choice(): void
    {
        [$cust] = $this->b7Scene();

        $this->deactivate($cust)->assertStatus(422)
            ->assertJsonPath('message', 'Akun ini masih punya 2 tiket terbuka. Pilih: pindahkan pelapor atau tutup tiketnya.');
        $this->assertTrue($cust->fresh()->isActive());
    }

    public function test_move_reporter_to_a_colleague(): void
    {
        [$cust, $budi, $open] = $this->b7Scene();
        Sanctum::actingAs($this->admin);

        $this->postJson("/api/admin/users/{$cust->id}/deactivate", ['reason' => 'Keluar', 'ticket_action' => 'move', 'new_reporter_id' => $budi->id])->assertOk();

        $this->assertFalse($cust->fresh()->isActive());
        foreach ($open as $t) {
            $this->assertSame($budi->id, (int) $t->fresh()->created_by);
            $ev = \App\Models\TicketEvent::where('ticket_id', $t->id)->where('type', 'reporter_changed')->firstOrFail();
            $this->assertSame($this->admin->id, (int) $ev->actor_id);
        }
        $history = app(\App\Services\TicketHistoryService::class);
        $this->assertContains('Pelapor dipindah: Customer Uji → Budi Santoso', array_column($history->forStaff($open[0]->fresh()), 'title'));
        $this->assertContains('Pelapor kini Budi Santoso', array_column($history->forCustomer($open[0]->fresh()), 'title'));
    }

    public function test_close_all_open_tickets_with_a_note(): void
    {
        [$cust, , $open] = $this->b7Scene();
        Sanctum::actingAs($this->admin);

        $this->postJson("/api/admin/users/{$cust->id}/deactivate", ['reason' => 'Keluar', 'ticket_action' => 'close'])->assertOk();

        foreach ($open as $t) {
            $t = $t->fresh();
            $this->assertSame('closed', $t->status);
            $this->assertSame($this->admin->id, (int) $t->closed_by);
            $this->assertSame('Ditutup karena akun pelapor dinonaktifkan: Keluar',
                \App\Models\TicketEvent::where('ticket_id', $t->id)->where('type', 'closed')->value('note'));
        }
    }

    public function test_invalid_colleague_is_rejected_and_nothing_changes(): void
    {
        [$cust, , $open] = $this->b7Scene();
        $outsider = $this->userWithRole('custstaff', ['organization_id' => Organization::factory()->create()->id]);
        $gone = $this->userWithRole('custstaff', ['organization_id' => $cust->organization_id, 'deactivated_at' => now()]);
        Sanctum::actingAs($this->admin);

        foreach ([$outsider->id, $gone->id, $cust->id, null] as $id) {
            $this->postJson("/api/admin/users/{$cust->id}/deactivate", ['reason' => 'Keluar', 'ticket_action' => 'move', 'new_reporter_id' => $id])
                ->assertStatus(422)->assertJsonPath('message', 'Pilih rekan aktif dari organisasi yang sama.');
        }
        $this->assertTrue($cust->fresh()->isActive());
        $this->assertSame($cust->id, (int) $open[0]->fresh()->created_by);
    }

    public function test_customer_without_open_tickets_keeps_the_old_flow(): void
    {
        $cust = $this->customerWithPassword();
        Ticket::factory()->create(['organization_id' => $cust->organization_id, 'created_by' => $cust->id, 'status' => 'closed']);

        $this->deactivate($cust)->assertOk();
    }
}
