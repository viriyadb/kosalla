<?php

namespace Tests\Unit\Support;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use App\Support\EmailFormat;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class EmailFormatTest extends TestCase
{
    public function test_date_time_is_wib_indonesian(): void
    {
        $this->assertSame('21 Nov 2026, 09.14 WIB', EmailFormat::dateTime(Carbon::parse('2026-11-21 02:14:03', 'UTC')));
        $this->assertSame('2 Des 2026, 11.40 WIB', EmailFormat::dateTime(Carbon::parse('2026-12-02 04:40:00', 'UTC')));
        $this->assertNull(EmailFormat::dateTime(null));
    }

    public function test_date_only(): void
    {
        $this->assertSame('24 Nov 2026', EmailFormat::date(Carbon::parse('2026-11-24 00:00:00', 'UTC')));
        $this->assertNull(EmailFormat::date(null));
    }

    public function test_duration(): void
    {
        $from = Carbon::parse('2026-11-21 09:00:00');
        $this->assertSame('4 hari 6 jam', EmailFormat::duration($from, $from->copy()->addDays(4)->addHours(6)->addMinutes(20)));
        $this->assertSame('4 hari', EmailFormat::duration($from, $from->copy()->addDays(4)->addMinutes(20)));
        $this->assertSame('3 jam 5 menit', EmailFormat::duration($from, $from->copy()->addHours(3)->addMinutes(5)));
        $this->assertSame('3 jam', EmailFormat::duration($from, $from->copy()->addHours(3)->addSeconds(30)));
        $this->assertSame('12 menit', EmailFormat::duration($from, $from->copy()->addMinutes(12)));
        $this->assertSame('0 menit', EmailFormat::duration($from, $from->copy()->subHour()));
    }

    public function test_initials(): void
    {
        $this->assertSame('AP', EmailFormat::initials('Andi Pratama'));
        $this->assertSame('SW', EmailFormat::initials('  sari   wulandari putri '));
        $this->assertSame('B', EmailFormat::initials('budi'));
        $this->assertSame('?', EmailFormat::initials(''));
        $this->assertSame('?', EmailFormat::initials(null));
    }

    public function test_status_and_priority_labels(): void
    {
        $this->assertSame('Open', EmailFormat::statusLabel('open'));
        $this->assertSame('In Progress', EmailFormat::statusLabel('in_progress'));
        $this->assertSame('Resolved', EmailFormat::statusLabel('RESOLVED'));
        $this->assertSame('Closed', EmailFormat::statusLabel('closed'));
        $this->assertSame('Waiting Vendor', EmailFormat::statusLabel('waiting_vendor'));
        $this->assertNull(EmailFormat::statusLabel(null));
        $this->assertNull(EmailFormat::statusLabel(''));

        $this->assertSame('Rendah', EmailFormat::priorityLabel('low'));
        $this->assertSame('Normal', EmailFormat::priorityLabel('normal'));
        $this->assertSame('Sedang', EmailFormat::priorityLabel('medium'));
        $this->assertSame('Tinggi', EmailFormat::priorityLabel('high'));
        $this->assertSame('Mendesak', EmailFormat::priorityLabel('urgent'));
        $this->assertSame('Kritis', EmailFormat::priorityLabel('kritis'));
        $this->assertNull(EmailFormat::priorityLabel(null));
    }

    public function test_snippet_strips_tags_and_truncates(): void
    {
        $this->assertSame('Halo Pak, mohon kirim log.', EmailFormat::snippet("<p>Halo&nbsp;Pak,</p>\n<p>mohon   kirim <b>log</b>.</p>"));
        $this->assertSame('a &lt; b', e(EmailFormat::snippet('<p>a &lt; b</p>')));
        $long = str_repeat('kata ', 60);
        $cut = EmailFormat::snippet($long, 20);
        $this->assertSame('kata kata kata kata…', $cut);
        $this->assertStringEndsWith('…', $cut);
        $this->assertSame('', EmailFormat::snippet(null));
    }

    public function test_sender_origin(): void
    {
        $staff = (new User)->forceFill(['master_role_id' => 2]);
        $admin = (new User)->forceFill(['master_role_id' => 1]);
        $cust = (new User)->forceFill(['master_role_id' => 3]);
        $cust->setRelation('organization', (new Organization)->forceFill(['name' => 'CV Mitra Agro']));
        $noOrg = (new User)->forceFill(['master_role_id' => 3]);
        $noOrg->setRelation('organization', null);

        $this->assertSame('Viriya', EmailFormat::senderOrigin($staff, 'PT Lain'));
        $this->assertSame('Viriya', EmailFormat::senderOrigin($admin, 'PT Lain'));
        $this->assertSame('CV Mitra Agro', EmailFormat::senderOrigin($cust, 'PT Lain'));
        $this->assertSame('PT Lain', EmailFormat::senderOrigin($noOrg, 'PT Lain'));
        $this->assertSame('PT Lain', EmailFormat::senderOrigin(null, 'PT Lain'));
    }

    public function test_ticket_reason_priority_order(): void
    {
        $ticket = (new Ticket)->forceFill(['created_by' => 10, 'assigned_to' => 20]);
        $ticket->setRelation('organization', (new Organization)->forceFill(['name' => 'CV Mitra Agro']));

        $pic = $this->user(20, 2);
        $reporter = $this->user(10, 3);
        $staff = $this->user(30, 2);
        $orgUser = $this->user(40, 3);

        $this->assertSame('Anda menerima email ini karena Anda PIC tiket ini.', EmailFormat::ticketReason($pic, $ticket));
        $this->assertSame('Anda menerima email ini karena Anda pelapor tiket ini.', EmailFormat::ticketReason($reporter, $ticket));
        $this->assertSame('Anda menerima email ini karena Anda staf Viriya yang menangani tiket CV Mitra Agro.', EmailFormat::ticketReason($staff, $ticket));
        $this->assertSame('Anda menerima email ini karena Anda pengguna CV Mitra Agro.', EmailFormat::ticketReason($orgUser, $ticket));

        $noOrg = (new Ticket)->forceFill(['created_by' => 10]);
        $noOrg->setRelation('organization', null);
        $this->assertSame('Anda menerima email ini karena Anda terkait dengan tiket ini.', EmailFormat::ticketReason($orgUser, $noOrg));
        $this->assertSame('Anda menerima email ini karena Anda staf Viriya yang menangani tiket ini.', EmailFormat::ticketReason($staff, $noOrg));
    }

    private function user(int $id, int $role): User
    {
        $u = (new User)->forceFill(['master_role_id' => $role]);
        $u->id = $id;

        return $u;
    }
}
