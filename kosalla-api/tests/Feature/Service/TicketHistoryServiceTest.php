<?php

namespace Tests\Feature\Service;

use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\TicketHistoryService;
use Tests\Feature\ApiTestCase;

class TicketHistoryServiceTest extends ApiTestCase
{
    private function svc(): TicketHistoryService
    {
        return app(TicketHistoryService::class);
    }

    /** Satu tiket dengan riwayat lengkap seperti mockup f3. */
    private function fullStory(): Ticket
    {
        $hendra = User::factory()->create(['name' => 'Hendra Gunawan']);
        $sari = User::factory()->create(['name' => 'Sari Wulandari']);
        $andi = User::factory()->create(['name' => 'Andi Pratama']);
        $budi = User::factory()->create(['name' => 'Budi Santoso']);
        $db = TeamGroup::factory()->create(['name' => 'Divisi Database']);
        $infra = TeamGroup::factory()->create(['name' => 'Divisi Infrastruktur']);
        $ticket = Ticket::factory()->create(['created_by' => $hendra->id]);

        $base = now()->subDay();
        $e = fn (string $type, array $a, int $min) => TicketEvent::record($ticket, $type, $a + ['created_at' => $base->copy()->addMinutes($min)]);

        $e(TicketEvent::CREATED, ['actor_id' => $hendra->id, 'note' => 'Produk PostgreSQL Enterprise · prioritas high'], 0);
        $e(TicketEvent::DISTRIBUTED, ['to_team_group_id' => $db->id, 'note' => 'Dari produk PostgreSQL Enterprise'], 0);
        $e(TicketEvent::PIC_AUTO, ['to_user_id' => $sari->id, 'to_team_group_id' => $db->id, 'note' => 'Tiket aktif paling sedikit (2).'], 1);
        $e(TicketEvent::PIC_CHANGED, ['actor_id' => $budi->id, 'from_user_id' => $sari->id, 'to_user_id' => $andi->id, 'reason' => 'Cuti', 'note' => 'Andi pegang migrasi skema'], 60);
        $e(TicketEvent::TRANSFERRED, ['actor_id' => $budi->id, 'from_team_group_id' => $db->id, 'to_team_group_id' => $infra->id, 'note' => 'Masalah jaringan'], 90);
        $e(TicketEvent::PIC_WAITING, ['to_team_group_id' => $infra->id, 'note' => 'Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit.'], 90);
        $e(TicketEvent::CLOSED, ['actor_id' => $andi->id, 'meta' => ['as' => 'pic']], 120);
        $e(TicketEvent::REOPENED, ['actor_id' => $budi->id], 130);

        return $ticket;
    }

    public function test_record_persists_all_columns(): void
    {
        $ticket = Ticket::factory()->create();
        $ev = TicketEvent::record($ticket, TicketEvent::PIC_CHANGED, [
            'actor_id' => 1, 'from_user_id' => 2, 'to_user_id' => 3,
            'from_team_group_id' => 4, 'to_team_group_id' => 5,
            'reason' => 'Cuti', 'note' => 'catatan', 'meta' => ['x' => 1],
        ]);

        $fresh = TicketEvent::find($ev->id);
        $this->assertSame($ticket->id, (int) $fresh->ticket_id);
        $this->assertSame('pic_changed', $fresh->type);
        $this->assertSame(['x' => 1], $fresh->meta);
        $this->assertNotNull($fresh->created_at);
        $this->assertSame(5, (int) $fresh->to_team_group_id);
    }

    public function test_staff_timeline_renders_every_type_in_order(): void
    {
        $items = $this->svc()->forStaff($this->fullStory());

        $this->assertSame([
            ['Tiket dibuat oleh Hendra Gunawan', 'Produk PostgreSQL Enterprise · prioritas high'],
            ['Masuk Divisi Database', 'Dari produk PostgreSQL Enterprise'],
            ['PIC otomatis: Sari Wulandari', 'Tiket aktif paling sedikit (2).'],
            ['PIC diganti: Sari Wulandari → Andi Pratama', 'Oleh Budi Santoso · alasan: Cuti · Andi pegang migrasi skema'],
            ['Dilempar ke Divisi Infrastruktur oleh Budi Santoso', 'Dari Divisi Database · alasan: Masalah jaringan'],
            ['Menunggu PIC di Divisi Infrastruktur', 'Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit.'],
            ['Ditutup oleh Andi Pratama (PIC)', null],
            ['Dibuka kembali oleh Budi Santoso', null],
        ], array_map(fn ($i) => [$i['title'], $i['detail']], $items));

        $this->assertSame('created', $items[0]['type']);
        $this->assertSame('Hendra Gunawan', $items[0]['actor']['name']);
        $this->assertNull($items[1]['actor']);
        $this->assertNotEmpty($items[0]['at']);
    }

    public function test_customer_timeline_hides_internal_events_and_reasons(): void
    {
        $items = $this->svc()->forCustomer($this->fullStory());

        $this->assertSame([
            ['created', 'Tiket dibuat oleh Hendra Gunawan', null],
            // Revisi B13: PIC sebelumnya tidak disebut namanya ke customer.
            ['pic_auto', 'Ditangani tim Viriya', null],
            ['pic_changed', 'Tiket kini ditangani Andi Pratama', null],
            ['closed', 'Ditutup oleh Andi Pratama', null],
            ['reopened', 'Dibuka kembali oleh Budi Santoso', null],
        ], array_map(fn ($i) => [$i['type'], $i['title'], $i['detail']], $items));

        // Pelaku ganti PIC (Team Lead) tidak dibocorkan ke customer.
        $byType = collect($items)->keyBy('type');
        $this->assertNull($byType['pic_auto']['actor']);
        $this->assertNull($byType['pic_changed']['actor']);
        $this->assertNotNull($byType['closed']['actor']);

        $json = json_encode($items);
        $this->assertStringNotContainsString('Budi Santoso', json_encode($byType['pic_changed']));
        $this->assertStringNotContainsString('Cuti', $json);
        $this->assertStringNotContainsString('Divisi', $json);
        $this->assertStringNotContainsString('Masalah jaringan', $json);
    }

    public function test_pic_changed_from_nobody_and_close_roles_render(): void
    {
        $budi = User::factory()->create(['name' => 'Budi Santoso']);
        $andi = User::factory()->create(['name' => 'Andi Pratama']);
        $ticket = Ticket::factory()->create();
        TicketEvent::record($ticket, TicketEvent::PIC_CHANGED, ['actor_id' => $budi->id, 'to_user_id' => $andi->id, 'reason' => 'Lainnya', 'note' => 'Langsung saya tunjuk']);
        TicketEvent::record($ticket, TicketEvent::CLOSED, ['actor_id' => $budi->id, 'meta' => ['as' => 'lead']]);
        TicketEvent::record($ticket, TicketEvent::CLOSED, ['actor_id' => $budi->id, 'meta' => ['as' => 'superadmin']]);

        $titles = array_column($this->svc()->forStaff($ticket), 'title');

        $this->assertSame([
            'PIC ditetapkan: Andi Pratama',
            'Ditutup oleh Budi Santoso (Team Lead)',
            'Ditutup oleh Budi Santoso (Admin)',
        ], $titles);
    }

    public function test_deleted_user_and_system_actor_have_fallback_names(): void
    {
        $ticket = Ticket::factory()->create();
        TicketEvent::record($ticket, TicketEvent::PIC_AUTO, ['to_user_id' => 999999, 'note' => 'x']);
        TicketEvent::record($ticket, TicketEvent::CLOSED, []);

        $titles = array_column($this->svc()->forStaff($ticket), 'title');

        $this->assertSame(['PIC otomatis: (pengguna dihapus)', 'Ditutup oleh Sistem'], $titles);
    }

    public function test_for_user_picks_view_by_role(): void
    {
        $ticket = $this->fullStory();
        $staff = $this->userWithRole('viriyastaff');
        $cust = $this->userWithRole('custstaff');

        $this->assertCount(8, $this->svc()->forUser($ticket, $staff));
        $this->assertCount(5, $this->svc()->forUser($ticket, $cust));
    }
}
