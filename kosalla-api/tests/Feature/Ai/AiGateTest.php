<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\Organization;
use App\Services\Ai\AiGate;
use Tests\Feature\ApiTestCase;

/** G4 tahap 1 Task 4: fitur AI jalan hanya bila tombol utama + fitur + organisasi nyala. */
class AiGateTest extends ApiTestCase
{
    private function settings(bool $global, bool $draft = true): void
    {
        $s = AiSetting::current();
        $s->fill(['enabled' => $global, 'draft_enabled' => $draft])->save();
    }

    public function test_allows_only_when_global_feature_and_org_are_on(): void
    {
        $on = Organization::factory()->create();
        $on->forceFill(['ai_enabled' => true])->save();
        $off = Organization::factory()->create();
        $gate = app(AiGate::class);

        $this->settings(true, true);
        $this->assertTrue($gate->allows('draft', $on->id));
        $this->assertFalse($gate->allows('draft', $off->id), 'organisasi mati');

        $this->settings(true, false);
        $this->assertFalse($gate->allows('draft', $on->id), 'fitur mati');

        $this->settings(false, true);
        $this->assertFalse($gate->allows('draft', $on->id), 'tombol utama mati walau fitur & org nyala');
    }

    public function test_feature_on_ignores_organization(): void
    {
        $this->settings(true, true);
        $this->assertTrue(app(AiGate::class)->featureOn('draft'));
        $this->settings(false, true);
        $this->assertFalse(app(AiGate::class)->featureOn('draft'));
    }

    public function test_unknown_feature_is_false(): void
    {
        $org = Organization::factory()->create();
        $org->forceFill(['ai_enabled' => true])->save();
        $this->settings(true);

        $this->assertFalse(app(AiGate::class)->allows('ramalan', $org->id));
    }

    public function test_null_org_is_false(): void
    {
        $this->settings(true);
        $this->assertFalse(app(AiGate::class)->allows('assistant', null));
    }

    public function test_defaults_are_global_off_features_on(): void
    {
        AiSetting::query()->delete();
        $s = AiSetting::current();

        $this->assertFalse($s->enabled);
        $this->assertTrue($s->assistant_enabled && $s->draft_enabled && $s->topics_enabled && $s->summary_enabled);
    }

    public function test_new_organization_via_admin_api_has_ai_off(): void
    {
        $this->actingAsRole('superadmin');

        $id = $this->postJson('/api/admin/organizations', ['name' => 'PT Baru AI'])->assertCreated()->json('data.id');

        $this->assertFalse(Organization::findOrFail($id)->ai_enabled);
    }
}
