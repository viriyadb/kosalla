<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Project;
use App\Models\Ticket;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/**
 * Fitur A: organisasi yang punya proyek aktif → tiket wajib masuk proyek.
 * 1 proyek = diisi otomatis; 2+ = wajib pilih; 0 = seperti sebelumnya.
 */
class ProjectLockTest extends ApiTestCase
{
    use PenugasanFixtures;

    private Organization $org;
    private $item;
    private $cust;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        [$this->org, $location] = $this->orgWithContract();
        $db = $this->division($this->org, 'Divisi Database');
        $this->member($db, 'team-lead');
        $this->item = $this->productFor($this->org, $db);
        $this->cust = $this->customer($this->org, $location);
        Sanctum::actingAs($this->cust);
    }

    private function project(string $name, bool $active = true, ?Organization $org = null): Project
    {
        return Project::create(['organization_id' => ($org ?? $this->org)->id, 'name' => $name, 'is_active' => $active]);
    }

    private function submit(array $extra = [])
    {
        return $this->postJson('/api/portal/tickets', $this->ticketPayload($this->item, $extra));
    }

    public function test_tanpa_proyek_aktif_tetap_tanpa_proyek(): void
    {
        $this->project('Lama', false);
        $id = $this->submit()->assertCreated()->json('data.id');
        $this->assertNull(Ticket::find($id)->project_id);
    }

    public function test_satu_proyek_diisi_otomatis_walau_tidak_dikirim(): void
    {
        $p = $this->project('Migrasi Data Gudang');
        $id = $this->submit()->assertCreated()->json('data.id');
        $this->assertSame($p->id, (int) Ticket::find($id)->project_id);
    }

    public function test_satu_proyek_tidak_bisa_diganti_ke_proyek_lain(): void
    {
        $this->project('Migrasi Data Gudang');
        $foreign = $this->project('Org Lain', true, Organization::factory()->create());
        $this->submit(['project_id' => $foreign->id])
            ->assertStatus(422)->assertJsonPath('errors.project_id.0', 'Pilih proyek untuk tiket ini.');
    }

    public function test_dua_proyek_tanpa_pilihan_ditolak(): void
    {
        $this->project('JOSJIS');
        $this->project('Gudang Tahap 2');
        $this->submit()->assertStatus(422)->assertJsonPath('errors.project_id.0', 'Pilih proyek untuk tiket ini.');
    }

    public function test_dua_proyek_dengan_pilihan_valid_diterima(): void
    {
        $this->project('JOSJIS');
        $b = $this->project('Gudang Tahap 2');
        $id = $this->submit(['project_id' => $b->id])->assertCreated()->json('data.id');
        $this->assertSame($b->id, (int) Ticket::find($id)->project_id);
    }

    public function test_proyek_nonaktif_atau_milik_org_lain_ditolak(): void
    {
        $this->project('JOSJIS');
        $this->project('Gudang Tahap 2');
        $inactive = $this->project('Lama', false);
        $this->submit(['project_id' => $inactive->id])->assertStatus(422);
    }
}
