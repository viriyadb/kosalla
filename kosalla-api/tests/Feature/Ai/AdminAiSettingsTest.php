<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\AiSettingChange;
use App\Models\AiUsageDaily;
use App\Models\Organization;
use App\Services\Ai\Fake\FakeChatClient;
use Tests\Feature\ApiTestCase;

/** G4 tahap 1 Task 5: API Admin → Pengaturan AI (fitur 22). */
class AdminAiSettingsTest extends ApiTestCase
{
    private const ALL_ON = [
        'enabled' => true, 'assistant_enabled' => true, 'draft_enabled' => true,
        'topics_enabled' => true, 'summary_enabled' => true,
    ];

    public function test_non_superadmin_gets_403(): void
    {
        $org = Organization::factory()->create();
        foreach (['viriyastaff', 'custstaff'] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/admin/ai-settings')->assertForbidden();
            $this->putJson('/api/admin/ai-settings', self::ALL_ON)->assertForbidden();
            $this->putJson("/api/admin/ai-settings/organizations/{$org->id}", ['ai_enabled' => true])->assertForbidden();
            $this->getJson('/api/admin/ai-settings/status')->assertForbidden();
        }
    }

    public function test_get_returns_settings_organizations_and_defaults(): void
    {
        AiSetting::query()->delete();
        $org = Organization::factory()->create(['name' => 'PT Uji AI']);
        $this->actingAsRole('superadmin');

        $res = $this->getJson('/api/admin/ai-settings')->assertOk();

        $res->assertJsonPath('settings.enabled', false)->assertJsonPath('settings.draft_enabled', true);
        $row = collect($res->json('organizations'))->firstWhere('id', $org->id);
        $this->assertSame(['id' => $org->id, 'name' => 'PT Uji AI', 'ai_enabled' => false, 'changed_by' => null, 'changed_at' => null], $row);
    }

    public function test_update_settings_records_one_change_per_changed_field(): void
    {
        AiSetting::query()->delete();
        $this->actingAsRole('superadmin', ['name' => 'Admin Uji']);

        $res = $this->putJson('/api/admin/ai-settings', array_merge(self::ALL_ON, ['draft_enabled' => false]))
            ->assertOk();

        $res->assertJsonPath('settings.enabled', true)->assertJsonPath('settings.draft_enabled', false);
        $this->assertSame(2, AiSettingChange::count());
        $texts = collect($res->json('history'))->pluck('text')->all();
        $this->assertContains('AI di Kosalla: mati → nyala', $texts);
        $this->assertContains('Draf balasan: nyala → mati', $texts);
        $this->assertSame('Admin Uji', $res->json('history.0.by'));
    }

    public function test_saving_without_changes_adds_no_history(): void
    {
        AiSetting::query()->delete();
        $this->actingAsRole('superadmin');
        $this->putJson('/api/admin/ai-settings', self::ALL_ON)->assertOk();
        $before = AiSettingChange::count();

        $this->putJson('/api/admin/ai-settings', self::ALL_ON)->assertOk();

        $this->assertSame($before, AiSettingChange::count());
    }

    public function test_update_settings_validates_booleans(): void
    {
        $this->actingAsRole('superadmin');
        $this->putJson('/api/admin/ai-settings', ['enabled' => 'mungkin'])
            ->assertStatus(422)->assertJsonValidationErrors(['enabled', 'assistant_enabled']);
    }

    public function test_toggle_organization_records_change_and_returns_changed_by(): void
    {
        $org = Organization::factory()->create(['name' => 'PT Uji Gelombang']);
        $this->actingAsRole('superadmin', ['name' => 'Admin Uji']);

        $res = $this->putJson("/api/admin/ai-settings/organizations/{$org->id}", ['ai_enabled' => true])->assertOk();

        $this->assertTrue($org->fresh()->ai_enabled);
        $row = collect($res->json('organizations'))->firstWhere('id', $org->id);
        $this->assertTrue($row['ai_enabled']);
        $this->assertSame('Admin Uji', $row['changed_by']);
        $this->assertNotNull($row['changed_at']);
        $this->assertSame('PT Uji Gelombang: mati → nyala', $res->json('history.0.text'));

        // menyetel nilai yang sama tidak menambah riwayat
        $this->putJson("/api/admin/ai-settings/organizations/{$org->id}", ['ai_enabled' => true])->assertOk();
        $this->assertSame(1, AiSettingChange::where('organization_id', $org->id)->count());
    }

    public function test_usage_lists_last_7_days_only(): void
    {
        $org = Organization::factory()->create(['name' => 'PT Pakai']);
        $today = now('Asia/Jakarta')->toDateString();
        AiUsageDaily::create(['date' => $today, 'organization_id' => $org->id, 'feature' => 'assistant', 'count' => 5, 'unanswered' => 2]);
        AiUsageDaily::create(['date' => $today, 'organization_id' => $org->id, 'feature' => 'draft', 'count' => 3]);
        AiUsageDaily::create(['date' => now('Asia/Jakarta')->subDays(8)->toDateString(), 'organization_id' => $org->id, 'feature' => 'assistant', 'count' => 100]);
        $this->actingAsRole('superadmin');

        $row = collect($this->getJson('/api/admin/ai-settings')->json('usage'))->firstWhere('organization_id', $org->id);

        $this->assertSame(['organization_id' => $org->id, 'organization' => 'PT Pakai', 'assistant' => 5, 'draft' => 3,
            'summary' => 0, 'topics' => 0, 'document' => 0, 'unanswered' => 2], $row);
    }

    public function test_status_uses_ping(): void
    {
        $this->actingAsRole('superadmin');
        app(FakeChatClient::class)->up = false;
        $this->getJson('/api/admin/ai-settings/status')->assertOk()->assertJsonPath('ok', false);

        app(FakeChatClient::class)->up = true;
        $this->getJson('/api/admin/ai-settings/status')->assertOk()->assertJsonPath('ok', true);
    }
}
