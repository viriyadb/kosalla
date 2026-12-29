<?php

namespace Tests\Feature\Notification;

use App\Jobs\SendPasswordResetLink;
use App\Models\Contract;
use App\Models\Location;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;
use App\Notifications\PasswordResetLinkNotification;
use App\Notifications\TicketChatNotification;
use App\Notifications\TicketClosedNotification;
use App\Notifications\TicketCreatedNotification;
use App\Notifications\TicketTransferredNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Karakterisasi PENGIRIMAN email (fitur "Tampilan email baru").
 *
 * Test ini mengunci siapa menerima email apa untuk setiap pemicu, persis
 * seperti perilaku sebelum tampilan email diganti. Fitur tampilan baru TIDAK
 * boleh mengubah penerima/pemicu: kalau salah satu test ini merah setelah
 * perubahan tampilan, perubahannya yang salah.
 */
class NotificationDeliveryCharacterisationTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    /**
     * Org dengan satu tim aktif ter-attach (1 viriyastaff aktif + 1 nonaktif),
     * dua custstaff org (salah satunya pelapor), PIC viriyastaff di luar tim,
     * viriyastaff lain di luar tim, dan custstaff org lain.
     */
    private function scenario(): array
    {
        $org = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);

        $team = TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);

        $teamStaff = $this->userWithRole('viriyastaff');
        $team->users()->attach($teamStaff->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $inactiveStaff = $this->userWithRole('viriyastaff');
        $team->users()->attach($inactiveStaff->id, ['role' => 'engineer-staff', 'is_active' => false]);

        $reporter = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'location_id' => $location->id]);
        $orgUser = $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $pic = $this->userWithRole('viriyastaff');
        $otherStaff = $this->userWithRole('viriyastaff');
        $outsider = $this->userWithRole('custstaff', [
            'organization_id' => Organization::factory()->create()->id,
        ]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by' => $reporter->id,
            'assigned_to' => $pic->id,
            'status' => 'open',
        ]);

        return compact('org', 'location', 'team', 'teamStaff', 'inactiveStaff', 'reporter', 'orgUser', 'pic', 'otherStaff', 'outsider', 'ticket');
    }

    /**
     * Staf pengirim balasan: anggota aktif tim yang di-attach ke org (paket
     * penugasan G2: viriyastaff tanpa tim tidak melihat tiket). Sebagai anggota
     * tim ia memang penerima tim, jadi tetap muncul sekali seperti sebelumnya.
     */
    private function staffSender(array $s): User
    {
        $sender = $this->actingAsRole('viriyastaff');
        $s['team']->users()->attach($sender->id, ['role' => 'engineer-staff', 'is_active' => true]);

        return $sender;
    }

    /** Penerima persis: tiap user di $expected tepat sekali, total kiriman = jumlahnya. */
    private function assertDeliveredExactly(string $class, array $expected, array $notExpected): void
    {
        foreach ($expected as $user) {
            Notification::assertSentToTimes($user, $class, 1);
        }
        foreach ($notExpected as $user) {
            Notification::assertNotSentTo($user, $class);
        }
        Notification::assertCount(count($expected));
    }

    public function test_admin_ticket_create_recipients(): void
    {
        $s = $this->scenario();
        $creator = $this->actingAsRole('superadmin', ['organization_id' => $s['org']->id]);

        $this->postJson('/api/admin/tickets', [
            'subject' => 'Aplikasi error saat login',
            'description_html' => '<p>Detail masalah</p>',
            'priority' => 'high',
            'category' => 'software',
        ])->assertStatus(201);

        // tim + semua user org (pelapor lama, orgUser, pembuat yg se-org) + pembuat
        $this->assertDeliveredExactly(
            TicketCreatedNotification::class,
            [$s['teamStaff'], $s['reporter'], $s['orgUser'], $creator],
            [$s['inactiveStaff'], $s['pic'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_portal_ticket_create_recipients(): void
    {
        $s = $this->scenario();
        Contract::factory()->create([
            'organization_id' => $s['org']->id,
            'status' => 'active',
            'start_date' => now()->subDay(),
            'end_date' => now()->addYear(),
        ]);
        Sanctum::actingAs($s['reporter']);

        $this->postJson('/api/portal/tickets', [
            'subject' => 'Printer tidak menyala',
            'description_html' => '<p>Mohon dibantu.</p>',
            'category' => 'hardware',
            'priority' => 'high',
        ])->assertStatus(201);

        $this->assertDeliveredExactly(
            TicketCreatedNotification::class,
            [$s['teamStaff'], $s['reporter'], $s['orgUser']],
            [$s['inactiveStaff'], $s['pic'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_public_reply_from_customer_recipients(): void
    {
        $s = $this->scenario();
        Sanctum::actingAs($s['reporter']);

        $this->postJson("/api/tickets/{$s['ticket']->id}/comments", ['body' => 'Masih error'])
            ->assertStatus(201);

        // tim + user org lain + PIC; pengirim customer TIDAK dapat konfirmasi.
        $this->assertDeliveredExactly(
            TicketChatNotification::class,
            [$s['teamStaff'], $s['orgUser'], $s['pic']],
            [$s['reporter'], $s['inactiveStaff'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_public_reply_from_staff_recipients(): void
    {
        $s = $this->scenario();
        $sender = $this->staffSender($s);

        $this->postJson("/api/tickets/{$s['ticket']->id}/comments", ['body' => 'Sudah kami cek'])
            ->assertStatus(201);

        // tim + user org + pelapor + PIC + pengirim (konfirmasi).
        $this->assertDeliveredExactly(
            TicketChatNotification::class,
            [$s['teamStaff'], $s['reporter'], $s['orgUser'], $s['pic'], $sender],
            [$s['inactiveStaff'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_internal_note_recipients(): void
    {
        $s = $this->scenario();
        // PIC custstaff: tetap TIDAK boleh menerima catatan internal.
        $s['ticket']->update(['assigned_to' => $s['orgUser']->id]);
        $sender = $this->staffSender($s);

        $this->postJson("/api/tickets/{$s['ticket']->id}/comments", [
            'body' => 'Cek firewall dulu',
            'is_internal' => true,
        ])->assertStatus(201);

        $this->assertDeliveredExactly(
            TicketChatNotification::class,
            [$s['teamStaff'], $sender],
            [$s['reporter'], $s['orgUser'], $s['pic'], $s['inactiveStaff'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_internal_note_recipients_include_staff_pic(): void
    {
        $s = $this->scenario();
        $sender = $this->staffSender($s);

        $this->postJson("/api/tickets/{$s['ticket']->id}/comments", [
            'body' => 'Cek firewall dulu',
            'is_internal' => true,
        ])->assertStatus(201);

        $this->assertDeliveredExactly(
            TicketChatNotification::class,
            [$s['teamStaff'], $s['pic'], $sender],
            [$s['reporter'], $s['orgUser'], $s['inactiveStaff'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_close_recipients(): void
    {
        $s = $this->scenario();
        // Paket penugasan G2: yang boleh menutup hanya PIC / Team Lead divisi / superadmin.
        $closer = $this->actingAsRole('superadmin');

        $this->patchJson("/api/tickets/{$s['ticket']->id}/close")->assertOk();

        // tim + user org + pembuat + PIC; penutup bukan penerima (tak se-org/tim).
        $this->assertDeliveredExactly(
            TicketClosedNotification::class,
            [$s['teamStaff'], $s['reporter'], $s['orgUser'], $s['pic']],
            [$closer, $s['inactiveStaff'], $s['otherStaff'], $s['outsider']],
        );
    }

    public function test_transfer_recipients(): void
    {
        $s = $this->scenario();

        $target = TeamGroup::factory()->create(['is_active' => true]);
        $s['org']->teamGroups()->attach($target->id);
        $lead = $this->userWithRole('viriyastaff');
        $target->users()->attach($lead->id, ['role' => 'team-lead', 'is_active' => true]);
        // custstaff se-org yang jadi anggota tim tujuan: ikut menerima (perilaku lama).
        $target->users()->attach($s['orgUser']->id, ['role' => 'engineer-staff', 'is_active' => true]);
        $inactive = $this->userWithRole('viriyastaff');
        $target->users()->attach($inactive->id, ['role' => 'engineer-staff', 'is_active' => false]);
        $target->users()->attach($s['outsider']->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $this->actingAsRole('superadmin');

        $this->patchJson("/api/portal/tickets/{$s['ticket']->id}/transfer", [
            'to_team_group_id' => $target->id,
            'note' => 'Salah tim',
        ])->assertOk();

        $this->assertDeliveredExactly(
            TicketTransferredNotification::class,
            // Paket penugasan G2: lempar divisi → PIC dipilih otomatis di divisi
            // tujuan dan email hanya ke PIC baru itu (dulu: semua anggota tim tujuan).
            [$lead],
            [$s['orgUser'], $inactive, $s['outsider'], $s['teamStaff'], $s['reporter'], $s['pic']],
        );
    }

    public function test_forgot_password_sends_only_to_owner(): void
    {
        $owner = User::factory()->create(['email' => 'pemilik-email-baru@viriya.co.id']);
        $other = User::factory()->create();

        (new SendPasswordResetLink('pemilik-email-baru@viriya.co.id'))->handle();

        $this->assertDeliveredExactly(PasswordResetLinkNotification::class, [$owner], [$other]);
    }
}
