<?php

namespace Tests\Feature\Ai;

use App\Models\AssistantConversation;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 3 Task 6: halaman staf "Percakapan Asisten" (visibilitas §3.2). */
class AssistantConversationApiTest extends ApiTestCase
{
    use AssistantFixtures;

    private Organization $otherOrg;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpAssistant();
        $this->otherOrg = Organization::factory()->create(['name' => 'PT Lain']);
    }

    private function conv(Organization $org, ?string $outcome, string $question): AssistantConversation
    {
        $user = $org->is($this->org) ? $this->customer : $this->userWithRole('custstaff', ['organization_id' => $org->id]);
        $c = AssistantConversation::create(['organization_id' => $org->id, 'user_id' => $user->id, 'outcome' => $outcome]);
        $c->messages()->create(['role' => 'user', 'content' => $question]);
        $c->messages()->create(['role' => 'assistant', 'content' => 'Jawaban', 'sources' => [['type' => 'kb', 'title' => 'A', 'page' => null]]]);

        return $c;
    }

    private function teamStaffFor(Organization $org): User
    {
        $team = TeamGroup::factory()->create();
        DB::table('organization_team_groups')->insert(['organization_id' => $org->id, 'team_group_id' => $team->id, 'created_at' => now(), 'updated_at' => now()]);
        $staff = $this->userWithRole('viriyastaff');
        $staff->teamGroups()->attach($team->id, ['role' => 'engineer-staff', 'is_active' => true]);
        Sanctum::actingAs($staff);

        return $staff;
    }

    public function test_staff_list_respects_team_visibility_and_unanswered_filter(): void
    {
        $answered = $this->conv($this->org, 'terjawab', 'Cara backup?');
        $unanswered = $this->conv($this->org, 'belum_terjawab', 'Lisensi habis?');
        $hidden = $this->conv($this->otherOrg, 'belum_terjawab', 'Rahasia org lain');
        $this->teamStaffFor($this->org);

        $ids = collect($this->getJson('/api/assistant-conversations')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$answered->id, $unanswered->id], $ids);
        $this->assertNotContains($hidden->id, $ids);

        $res = $this->getJson('/api/assistant-conversations?belum_terjawab=1')->assertOk();
        $this->assertSame([$unanswered->id], collect($res->json('data'))->pluck('id')->all());
        $res->assertJsonPath('data.0.first_question', 'Lisensi habis?')
            ->assertJsonPath('data.0.organization', 'PT Uji Asisten')
            ->assertJsonPath('data.0.user', 'Customer Uji')
            ->assertJsonPath('data.0.outcome', 'belum_terjawab');
    }

    public function test_rentang_hari_membatasi_daftar_menurut_waktu_terakhir(): void
    {
        $baru = $this->conv($this->org, null, 'Baru');
        $lama = $this->conv($this->org, null, 'Lama');
        AssistantConversation::withoutTimestamps(fn () => $lama->forceFill(['updated_at' => now()->subDays(8)])->save());
        $this->teamStaffFor($this->org);
        $ids = fn (string $qs) => collect($this->getJson("/api/assistant-conversations{$qs}")->assertOk()->json('data'))->pluck('id')->all();

        $this->assertSame([$baru->id], $ids('?days=7'));
        $this->assertEqualsCanonicalizing([$baru->id, $lama->id], $ids('?days=30'));
        $this->assertEqualsCanonicalizing([$baru->id, $lama->id], $ids(''));
        $this->getJson('/api/assistant-conversations?days=abc')->assertUnprocessable();
    }

    public function test_superadmin_sees_all(): void
    {
        $a = $this->conv($this->org, null, 'Satu');
        $b = $this->conv($this->otherOrg, null, 'Dua');
        $this->actingAsRole('superadmin');

        $ids = collect($this->getJson('/api/assistant-conversations')->json('data'))->pluck('id')->all();

        $this->assertContains($a->id, $ids);
        $this->assertContains($b->id, $ids);
    }

    public function test_staff_detail_and_outside_visibility_404(): void
    {
        $own = $this->conv($this->org, null, 'Cara backup?');
        $hidden = $this->conv($this->otherOrg, null, 'Rahasia');
        $this->teamStaffFor($this->org);

        $this->getJson("/api/assistant-conversations/{$own->id}")->assertOk()
            ->assertJsonPath('organization', 'PT Uji Asisten')
            ->assertJsonPath('messages.1.sources.0.title', 'A');
        $this->getJson("/api/assistant-conversations/{$hidden->id}")->assertNotFound();
    }

    public function test_customer_cannot_list_staff_conversations(): void
    {
        Sanctum::actingAs($this->customer);

        $this->getJson('/api/assistant-conversations')->assertForbidden();
    }

    public function test_hasil_produk_lain_tampil_dan_tidak_ikut_saringan_belum_terjawab(): void
    {
        $c = $this->conv($this->org, 'produk_lain', 'bifast error');
        $this->teamStaffFor($this->org);

        $this->assertContains('produk_lain', AssistantConversation::OUTCOMES);
        $this->getJson('/api/assistant-conversations')->assertOk()
            ->assertJsonPath('data.0.id', $c->id)->assertJsonPath('data.0.outcome', 'produk_lain');
        $this->getJson('/api/assistant-conversations?belum_terjawab=1')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/assistant-conversations/{$c->id}")->assertOk()
            ->assertJsonPath('messages.1.other_product', false);
    }

    /** Sama dengan daftar tiket (ACC 2026-11-25 (b)): staf tanpa tim aktif tidak melihat percakapan organisasi mana pun. */
    public function test_staf_tanpa_tim_tidak_melihat_percakapan_apa_pun(): void
    {
        $c = $this->conv($this->org, 'belum_terjawab', 'Lisensi habis?');
        $this->conv($this->otherOrg, 'terjawab', 'Rahasia org lain');
        Sanctum::actingAs($this->userWithRole('viriyastaff'));

        $this->assertSame([], $this->getJson('/api/assistant-conversations')->assertOk()->json('data'));
        $this->getJson("/api/assistant-conversations/{$c->id}")->assertNotFound();
    }
}
