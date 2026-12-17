<?php

namespace Tests\Feature\Penugasan;

use App\Models\Project;
use App\Models\Ticket;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/**
 * Tiket proyek yang masalahnya di luar proyek (mis. produk Oracle, proyek
 * gudang): PM boleh meneruskan ke divisi PRODUK tiket walau bukan divisi proyek.
 */
class PmProductRouteTest extends ApiTestCase
{
    use PenugasanFixtures;

    private array $s;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        [$org, $location] = $this->orgWithContract();
        $appDiv = $this->division($org, 'Divisi Aplikasi');
        $dbDiv = $this->division($org, 'Divisi Database');
        $other = $this->division($org, 'Divisi Jaringan');
        $this->member($appDiv);
        $andi = $this->member($dbDiv, 'engineer-staff', ['name' => 'Andi Oracle']);
        $pm = $this->userWithRole('viriyastaff', ['name' => 'Rina Kartika']);
        $project = Project::create(['organization_id' => $org->id, 'name' => 'Migrasi Data Gudang', 'pm_user_id' => $pm->id, 'is_active' => true]);
        $project->teamGroups()->sync([$appDiv->id]); // divisi Database BUKAN divisi proyek
        $oracle = $this->productFor($org, $dbDiv);
        $cust = $this->customer($org, $location);

        Sanctum::actingAs($cust);
        $id = $this->postJson('/api/portal/tickets', $this->ticketPayload($oracle, ['project_id' => $project->id]))
            ->assertCreated()->json('data.id');

        $this->s = compact('appDiv', 'dbDiv', 'other', 'andi', 'pm') + ['ticket' => Ticket::findOrFail($id)];
    }

    public function test_antrean_pm_menawarkan_divisi_produk(): void
    {
        Sanctum::actingAs($this->s['pm']);

        $row = $this->getJson('/api/portal/distribution')->assertOk()->json('data.waiting.0');
        $this->assertSame($this->s['dbDiv']->id, $row['product_team']['id']);
        $this->assertSame('Divisi Database', $row['product_team']['name']);
    }

    public function test_pm_meneruskan_sesuai_produk_ke_divisi_di_luar_proyek(): void
    {
        Sanctum::actingAs($this->s['pm']);

        $this->postJson("/api/portal/tickets/{$this->s['ticket']->id}/distribute", ['team_group_id' => $this->s['dbDiv']->id])
            ->assertOk()->assertJsonPath('data.pic.name', 'Andi Oracle');

        $t = $this->s['ticket']->fresh();
        $this->assertSame($this->s['dbDiv']->id, (int) $t->team_group_id);
        $this->assertStringContainsString('sesuai produk', (string) $t->events()->where('type', 'distributed')->latest('id')->value('note'));
    }

    public function test_divisi_lain_di_luar_proyek_dan_produk_tetap_ditolak(): void
    {
        Sanctum::actingAs($this->s['pm']);

        $this->postJson("/api/portal/tickets/{$this->s['ticket']->id}/distribute", ['team_group_id' => $this->s['other']->id])
            ->assertStatus(422)->assertJsonPath('message', 'Divisi harus salah satu divisi proyek ini.');
    }
}
