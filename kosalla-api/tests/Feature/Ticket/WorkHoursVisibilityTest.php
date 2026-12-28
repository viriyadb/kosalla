<?php

namespace Tests\Feature\Ticket;

use App\Models\Location;
use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Jam pengerjaan tampil di detail tiket staf dan tidak pernah sampai ke customer. */
class WorkHoursVisibilityTest extends ApiTestCase
{
    use PenugasanFixtures;

    private const NOTE = 'Perbaikan routing lewat remote.';

    /** Pengisi jam: tidak muncul di tiket selain sebagai pengisi, jadi namanya pun bisa diperiksa. */
    private const FILLER = 'Budi Pengisi Jam';

    private const RAW = ['work_minutes', 'work_date', 'work_note', 'work_by', 'work_at'];

    private Organization $org;

    private Location $location;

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

        [$this->org, $this->location] = $this->orgWithContract();
        $team = $this->division($this->org);
        $this->andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Engineer']);
        $this->dina = $this->member($team, 'engineer-staff', ['name' => 'Dina DBA']);
        $this->lead = $this->member($team, 'team-lead', ['name' => self::FILLER]);
        $this->admin = $this->userWithRole('superadmin');
        $this->customer = $this->customer($this->org, $this->location);
        $this->ticket = Ticket::factory()->create([
            'organization_id' => $this->org->id,
            'team_group_id'   => $team->id,
            'assigned_to'     => $this->andi->id,
            'created_by'      => $this->customer->id,
            'status'          => 'open',
        ]);
    }

    private function fillHours(): TestResponse
    {
        Sanctum::actingAs($this->lead);

        return $this->putJson("/api/tickets/{$this->ticket->id}/work-hours", [
            'minutes' => 210, 'work_date' => '2026-12-26', 'note' => self::NOTE,
        ])->assertOk();
    }

    private function close(): TestResponse
    {
        Sanctum::actingAs($this->andi);

        return $this->patchJson("/api/tickets/{$this->ticket->id}/close")->assertOk();
    }

    private function detail(User $who): array
    {
        Sanctum::actingAs($who);

        return $this->getJson("/api/portal/tickets/{$this->ticket->id}")->assertOk()->json('data');
    }

    private function assertNoRawColumns(TestResponse $res, string $where): void
    {
        foreach (self::RAW as $key) {
            $this->assertStringNotContainsString("\"{$key}\"", $res->getContent(), $where);
        }
    }

    private function assertNothingAboutWorkHours(TestResponse $res, string $where): void
    {
        $body = json_encode($res->json(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $forbidden = [...self::RAW, '"work"', 'can_set_work_hours', 'work_hours', self::NOTE, self::FILLER];
        foreach ($forbidden as $text) {
            $this->assertStringNotContainsString($text, $body, $where);
        }
        $this->assertStringNotContainsStringIgnoringCase('jam pengerjaan', $body, $where);
    }

    public function test_staf_melihat_work_dan_can_set_work_hours(): void
    {
        $empty = $this->detail($this->andi);
        $this->assertArrayHasKey('work', $empty);
        $this->assertNull($empty['work']);
        $this->assertTrue($empty['can_set_work_hours']);

        $this->fillHours();
        $work = [
            'minutes' => 210,
            'date'    => '2026-12-26',
            'note'    => self::NOTE,
            'by_name' => self::FILLER,
            'at'      => '2026-12-28T05:00:00.000000Z',
        ];
        foreach ([[$this->andi, true], [$this->lead, true], [$this->admin, true], [$this->dina, false]] as [$who, $canSet]) {
            $data = $this->detail($who);
            $this->assertSame($work, $data['work'], $who->name);
            $this->assertSame($canSet, $data['can_set_work_hours'], $who->name);
        }

        $this->close();
        foreach ([$this->andi, $this->lead, $this->admin, $this->dina] as $who) {
            $data = $this->detail($who);
            $this->assertSame($work, $data['work'], $who->name);
            $this->assertFalse($data['can_set_work_hours'], $who->name);
        }
    }

    public function test_customer_tidak_menerima_apa_pun_tentang_jam_pengerjaan(): void
    {
        $this->fillHours();
        $urls = [
            '/api/portal/tickets',
            "/api/portal/tickets/{$this->ticket->id}",
            "/api/portal/tickets/{$this->ticket->id}/history",
            '/api/portal/home/customer',
            "/api/tickets/{$this->ticket->id}/comments",
            "/api/tickets/{$this->ticket->id}/attachments",
            '/api/portal/inbox',
        ];

        // Terbuka lalu tertutup: jawaban customer tetap bersih di kedua keadaan.
        foreach (['terbuka', 'tertutup'] as $state) {
            if ($state === 'tertutup') {
                $this->close();
            }
            Sanctum::actingAs($this->customer);
            foreach ($urls as $url) {
                $this->assertNothingAboutWorkHours($this->getJson($url)->assertOk(), "{$state}: {$url}");
            }
            $this->assertSame($this->ticket->id, $this->getJson('/api/portal/tickets')->json('data.0.id'));
        }

        // SLA tiket memang hanya untuk staf.
        $this->getJson("/api/portal/tickets/{$this->ticket->id}/sla")->assertForbidden();
    }

    public function test_jawaban_customer_saat_membuat_tiket_membalas_dan_melampirkan_bersih(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        $this->fillHours();
        Sanctum::actingAs($this->customer);

        $this->assertNothingAboutWorkHours(
            $this->postJson("/api/tickets/{$this->ticket->id}/comments", ['body' => '<p>Terima kasih.</p>'])->assertCreated(),
            'balasan',
        );
        $this->assertNothingAboutWorkHours(
            $this->post("/api/tickets/{$this->ticket->id}/attachments", [
                'files' => [UploadedFile::fake()->create('log.pdf', 10, 'application/pdf')],
            ], ['Accept' => 'application/json'])->assertCreated(),
            'lampiran',
        );

        // Kolom jam yang diselipkan customer diabaikan dan tidak dipantulkan.
        $created = $this->postJson('/api/portal/tickets', $this->ticketPayload(
            $this->productFor($this->org, null),
            ['work_minutes' => 5, 'work_note' => self::NOTE],
        ))->assertCreated();
        $this->assertNothingAboutWorkHours($created, 'tiket baru');
        $this->assertDatabaseHas('tickets', ['id' => $created->json('data.id'), 'work_minutes' => null, 'work_note' => null]);
    }

    public function test_jawaban_staf_tidak_membawa_kolom_mentah(): void
    {
        $this->assertNoRawColumns($this->fillHours(), 'isi');
        $this->assertNoRawColumns($this->close(), 'tutup');
        $this->assertNoRawColumns($this->close(), 'tutup ulang');

        Sanctum::actingAs($this->admin);
        $this->assertNoRawColumns($this->getJson("/api/portal/tickets/{$this->ticket->id}")->assertOk(), 'detail');
        // Daftar tiket mewajibkan akun terhubung ke organisasi.
        $this->andi->forceFill(['organization_id' => $this->org->id])->save();
        Sanctum::actingAs($this->andi);
        $list = $this->getJson('/api/portal/tickets')->assertOk();
        $this->assertSame($this->ticket->id, $list->json('data.0.id'));
        $this->assertNoRawColumns($list, 'daftar');
    }

    public function test_jawaban_hapus_tidak_membawa_kolom_mentah(): void
    {
        $this->fillHours();

        $this->assertNoRawColumns($this->deleteJson("/api/tickets/{$this->ticket->id}/work-hours")->assertOk(), 'hapus');
    }

    /** Relasi workBy terserialisasi sebagai "work_by", jadi harus ikut disembunyikan. */
    public function test_model_menyembunyikan_kolom_dan_relasi_pengisi(): void
    {
        $this->fillHours();
        $ticket = Ticket::with('workBy')->findOrFail($this->ticket->id);

        $this->assertSame(self::FILLER, $ticket->workBy->name);
        $this->assertSame([], array_values(array_intersect(self::RAW, array_keys($ticket->toArray()))));
    }
}
