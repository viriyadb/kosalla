<?php

namespace Tests\Feature\Ticket;

use App\Models\Ticket;
use App\Models\TicketEvent;
use App\Models\User;
use App\Services\TicketWorkHoursService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** PUT/DELETE /tickets/{id}/work-hours: hanya selama tiket terbuka, tercatat di riwayat staf. */
class WorkHoursTest extends ApiTestCase
{
    use PenugasanFixtures;

    private const CLOSED = 'Jam pengerjaan hanya bisa diisi sebelum tiket ditutup.';

    private const FORBIDDEN = 'Hanya PIC, Team Lead divisi, atau admin yang bisa mengisi jam pengerjaan.';

    private Ticket $ticket;

    private User $andi;

    private User $dina;

    private User $lead;

    private User $admin;

    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        Carbon::setTestNow(Carbon::parse('2026-12-28 05:00:00', 'UTC'));

        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $this->andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Engineer']);
        $this->dina = $this->member($team, 'engineer-staff', ['name' => 'Dina DBA']);
        $this->lead = $this->member($team, 'team-lead', ['name' => 'Budi Santoso']);
        $this->admin = $this->userWithRole('superadmin');
        $this->customer = $this->customer($org, $location);
        $this->ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'team_group_id'   => $team->id,
            'assigned_to'     => $this->andi->id,
            'created_by'      => $this->customer->id,
            'status'          => 'open',
        ]);
    }

    private function fill(User $who, array $body, ?Ticket $ticket = null)
    {
        Sanctum::actingAs($who);

        return $this->putJson('/api/tickets/' . ($ticket ?? $this->ticket)->id . '/work-hours', $body);
    }

    private function remove(User $who, ?Ticket $ticket = null)
    {
        Sanctum::actingAs($who);

        return $this->deleteJson('/api/tickets/' . ($ticket ?? $this->ticket)->id . '/work-hours');
    }

    private function workEvents()
    {
        return TicketEvent::where('ticket_id', $this->ticket->id)
            ->whereIn('type', ['work_hours_set', 'work_hours_cleared'])->orderBy('id')->get();
    }

    /** Baris riwayat jam pengerjaan yang diterima $who. */
    private function history(User $who): array
    {
        Sanctum::actingAs($who);

        return collect($this->getJson("/api/portal/tickets/{$this->ticket->id}/history")->assertOk()->json('data'))
            ->filter(fn ($i) => str_contains($i['title'], 'Jam pengerjaan'))->values()->all();
    }

    public function test_pic_mengisi_jam_pengerjaan_dan_tercatat_di_riwayat(): void
    {
        $note = 'Perbaikan routing lewat remote.';
        $res = $this->fill($this->andi, ['minutes' => 210, 'work_date' => '2026-12-26', 'note' => $note])
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('message', 'Jam pengerjaan disimpan.');

        $this->assertSame([
            'minutes' => 210,
            'date'    => '2026-12-26',
            'note'    => $note,
            'by_name' => 'Andi Engineer',
            'at'      => '2026-12-28T05:00:00.000000Z',
        ], $res->json('data.work'));
        $this->assertDatabaseHas('tickets', [
            'id' => $this->ticket->id, 'work_minutes' => 210, 'work_date' => '2026-12-26',
            'work_note' => $note, 'work_by' => $this->andi->id,
        ]);
        $this->assertNotNull($this->ticket->fresh()->work_at);

        $events = $this->workEvents();
        $this->assertCount(1, $events);
        $this->assertSame('work_hours_set', $events[0]->type);
        $this->assertSame($this->andi->id, (int) $events[0]->actor_id);
        $this->assertEqualsCanonicalizing(['minutes', 'previous_minutes', 'work_date'], array_keys($events[0]->meta));
        $this->assertSame(210, $events[0]->meta['minutes']);
        $this->assertNull($events[0]->meta['previous_minutes']);
        $this->assertSame('2026-12-26', $events[0]->meta['work_date']);

        $rows = $this->history($this->andi);
        $this->assertSame('Jam pengerjaan diisi: 3 jam 30 menit oleh Andi Engineer', $rows[0]['title']);
        $this->assertSame("Dikerjakan 26 Des 2026 · {$note}", $rows[0]['detail']);
    }

    public function test_team_lead_dan_superadmin_boleh_staf_lain_ceo_dan_customer_tidak(): void
    {
        $this->fill($this->lead, ['minutes' => 60])->assertOk();
        $this->fill($this->admin, ['minutes' => 90])->assertOk();

        $ceo = $this->userWithRole('viriyastaff', ['is_ceo' => true]);
        foreach ([$this->dina, $ceo] as $who) {
            $this->fill($who, ['minutes' => 30])->assertForbidden()->assertJsonPath('message', self::FORBIDDEN);
            $this->remove($who)->assertForbidden()->assertJsonPath('message', self::FORBIDDEN);
        }
        $this->fill($this->customer, ['minutes' => 30])->assertForbidden();
        $this->remove($this->customer)->assertForbidden();

        $this->assertSame(90, $this->ticket->fresh()->work_minutes);
        $this->assertCount(2, $this->workEvents());
    }

    public function test_tiket_tertutup_terkunci_dan_tiket_internal_ditolak_422(): void
    {
        $this->fill($this->andi, ['minutes' => 210])->assertOk();
        Sanctum::actingAs($this->andi);
        $this->patchJson("/api/tickets/{$this->ticket->id}/close")->assertOk();

        foreach ([$this->andi, $this->lead, $this->admin] as $who) {
            $this->fill($who, ['minutes' => 240])->assertStatus(422)->assertJsonPath('message', self::CLOSED);
            $this->remove($who)->assertStatus(422)->assertJsonPath('message', self::CLOSED);
        }
        $this->assertSame(210, $this->ticket->fresh()->work_minutes);
        $this->assertCount(1, $this->workEvents());

        $internal = Ticket::factory()->create([
            'organization_id' => $this->ticket->organization_id,
            'assigned_to'     => $this->andi->id,
            'status'          => 'open',
            'is_internal'     => true,
        ]);
        $this->fill($this->andi, ['minutes' => 30], $internal)
            ->assertStatus(422)
            ->assertJsonPath('message', 'Tiket internal tidak memakai jam pengerjaan.');
        $this->remove($this->andi, $internal)->assertStatus(422);
        $this->assertDatabaseHas('tickets', ['id' => $internal->id, 'work_minutes' => null]);
    }

    /** Tiket ditutup orang lain setelah controller memuatnya: baris terbaru yang menentukan. */
    public function test_tiket_yang_baru_saja_ditutup_tetap_terkunci(): void
    {
        $stale = Ticket::findOrFail($this->ticket->id);
        Ticket::whereKey($this->ticket->id)->update(['status' => 'closed', 'closed_at' => now()]);
        $service = app(TicketWorkHoursService::class);

        foreach ([
            fn () => $service->set(clone $stale, $this->andi, 60, null, null),
            fn () => $service->clear(clone $stale, $this->andi),
        ] as $attempt) {
            try {
                $attempt();
                $this->fail('Seharusnya ditolak.');
            } catch (\DomainException $e) {
                $this->assertSame(self::CLOSED, $e->getMessage());
            }
        }

        $this->assertNull($this->ticket->fresh()->work_minutes);
        $this->assertCount(0, $this->workEvents());
    }

    public function test_batas_isian(): void
    {
        $this->fill($this->andi, [])->assertStatus(422)->assertJsonValidationErrors('minutes');
        $this->fill($this->andi, ['minutes' => 0])->assertStatus(422)->assertJsonValidationErrors('minutes');
        $this->fill($this->andi, ['minutes' => 60000])->assertStatus(422)->assertJsonValidationErrors('minutes');
        $this->fill($this->andi, ['minutes' => 1])->assertOk();
        $this->fill($this->andi, ['minutes' => 59999])->assertOk();

        $this->fill($this->andi, ['minutes' => 60, 'note' => str_repeat('a', 501)])
            ->assertStatus(422)->assertJsonValidationErrors('note');
        $this->fill($this->andi, ['minutes' => 60, 'note' => str_repeat('a', 500)])->assertOk();
        $this->fill($this->andi, ['minutes' => 60, 'note' => '   '])->assertOk()->assertJsonPath('data.work.note', null);

        // 18.00 UTC 28 Des = 01.00 WIB 29 Des: "hari ini" mengikuti WIB.
        Carbon::setTestNow(Carbon::parse('2026-12-28 18:00:00', 'UTC'));
        $this->fill($this->andi, ['minutes' => 60, 'work_date' => '2026-12-30'])
            ->assertStatus(422)->assertJsonValidationErrors('work_date');
        $this->fill($this->andi, ['minutes' => 60, 'work_date' => '2026-12-29'])->assertOk();
    }

    public function test_mengubah_mencatat_nilai_lama_dan_nilai_sama_tidak_mencatat_ulang(): void
    {
        $body = ['work_date' => '2026-12-26', 'note' => 'Remote.'];
        $this->fill($this->andi, ['minutes' => 210] + $body)->assertOk();
        $this->fill($this->andi, ['minutes' => 240] + $body)->assertOk();
        $this->fill($this->lead, ['minutes' => 240] + $body)->assertOk();

        $events = $this->workEvents();
        $this->assertCount(2, $events);
        $this->assertSame(210, $events[1]->meta['previous_minutes']);
        $this->assertSame($this->andi->id, (int) $this->ticket->fresh()->work_by);
        $this->assertSame(
            'Jam pengerjaan diubah: 3 jam 30 menit → 4 jam oleh Andi Engineer',
            $this->history($this->andi)[1]['title'],
        );

        // Hanya catatan yang berubah: tercatat, tanpa panah "4 jam → 4 jam".
        $this->fill($this->andi, ['minutes' => 240, 'work_date' => '2026-12-26', 'note' => 'Di lokasi.'])->assertOk();
        $rows = $this->history($this->andi);
        $this->assertCount(3, $rows);
        $this->assertSame('Jam pengerjaan diubah: 4 jam oleh Andi Engineer', $rows[2]['title']);
        $this->assertSame('Dikerjakan 26 Des 2026 · Di lokasi.', $rows[2]['detail']);
    }

    public function test_menghapus_mengosongkan_kolom_dan_tercatat(): void
    {
        $this->fill($this->andi, ['minutes' => 240, 'work_date' => '2026-12-26', 'note' => 'Remote.'])->assertOk();

        $res = $this->remove($this->andi)->assertOk()->assertJsonPath('message', 'Jam pengerjaan dihapus.');
        $this->assertSame(['work' => null], $res->json('data'));
        $this->assertDatabaseHas('tickets', [
            'id' => $this->ticket->id, 'work_minutes' => null, 'work_date' => null,
            'work_note' => null, 'work_by' => null, 'work_at' => null,
        ]);

        $this->remove($this->andi)->assertOk();
        $events = $this->workEvents();
        $this->assertCount(2, $events);
        $this->assertSame('work_hours_cleared', $events[1]->type);
        $this->assertSame(['previous_minutes' => 240], $events[1]->meta);
        $this->assertSame('Jam pengerjaan dihapus oleh Andi Engineer', $this->history($this->andi)[1]['title']);
    }

    public function test_riwayat_customer_tidak_memuat_jam_pengerjaan(): void
    {
        $this->fill($this->andi, ['minutes' => 210])->assertOk();
        $this->remove($this->andi)->assertOk();

        $this->assertCount(2, $this->history($this->andi));
        $this->assertSame([], $this->history($this->customer));
        $this->assertStringNotContainsString(
            'work_hours',
            $this->getJson("/api/portal/tickets/{$this->ticket->id}/history")->getContent(),
        );
    }

    public function test_tiket_yang_pernah_ditutup_tetap_terkunci_walau_statusnya_berubah_lagi(): void
    {
        // Jalur lama PATCH /tickets/{id}/status bisa membuka tiket tertutup: jam tetap terkunci.
        $this->fill($this->andi, ['minutes' => 300])->assertOk();
        TicketEvent::record($this->ticket, TicketEvent::CLOSED, ['actor_id' => $this->andi->id]);
        $this->ticket->forceFill(['status' => 'open', 'closed_at' => null])->save();
        TicketEvent::record($this->ticket, TicketEvent::REOPENED, ['actor_id' => $this->andi->id]);

        $this->fill($this->andi, ['minutes' => 200])->assertStatus(422)->assertJsonPath('message', self::CLOSED);
        $this->fill($this->admin, ['minutes' => 200])->assertStatus(422);
        $this->remove($this->andi)->assertStatus(422);
        $this->assertSame(300, $this->ticket->fresh()->work_minutes);
        $this->assertFalse(app(TicketWorkHoursService::class)->canSet($this->andi, $this->ticket->fresh()));
    }

    public function test_tanggal_tutup_terisi_atau_ejaan_status_lain_juga_terkunci(): void
    {
        // closed_at terisi tetapi status bukan "closed" (data balapan lama).
        $this->ticket->forceFill(['status' => 'in_progress', 'closed_at' => now()])->save();
        $this->fill($this->andi, ['minutes' => 60])->assertStatus(422)->assertJsonPath('message', self::CLOSED);

        foreach (['CLOSED', 'close', ' closed '] as $status) {
            $this->ticket->forceFill(['status' => $status, 'closed_at' => null])->save();
            $this->fill($this->andi, ['minutes' => 60])->assertStatus(422);
        }
        $this->assertNull($this->ticket->fresh()->work_minutes);
    }

    public function test_menit_harus_bilangan_bulat_sungguhan(): void
    {
        foreach ([true, 1.5, '1.5', -5, [60], 'abc', null] as $bad) {
            $this->fill($this->andi, ['minutes' => $bad])->assertStatus(422);
        }
        $this->assertNull($this->ticket->fresh()->work_minutes);
        $this->assertSame(0, $this->workEvents()->count());

        $this->fill($this->andi, ['minutes' => '90'])->assertOk();
        $this->assertSame(90, $this->ticket->fresh()->work_minutes);
    }

    public function test_pic_yang_diganti_tidak_bisa_lagi_mengisi(): void
    {
        $this->ticket->forceFill(['assigned_to' => $this->dina->id])->save();

        $this->fill($this->andi, ['minutes' => 60])->assertStatus(403)->assertJsonPath('message', self::FORBIDDEN);
        $this->fill($this->dina, ['minutes' => 60])->assertOk();
    }

    public function test_label_lama_pengerjaan(): void
    {
        $this->assertSame('30 menit', TicketWorkHoursService::label(30));
        $this->assertSame('1 jam', TicketWorkHoursService::label(60));
        $this->assertSame('3 jam 30 menit', TicketWorkHoursService::label(210));
        $this->assertSame('999 jam 59 menit', TicketWorkHoursService::label(TicketWorkHoursService::MAX_MINUTES));
    }
}
