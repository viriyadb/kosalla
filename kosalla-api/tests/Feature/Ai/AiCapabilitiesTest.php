<?php

namespace Tests\Feature\Ai;

use App\Models\AiSetting;
use App\Models\Organization;
use Tests\Feature\ApiTestCase;

/** G4 tahap 1 Task 5: fitur AI apa yang tersedia untuk user yang login. */
class AiCapabilitiesTest extends ApiTestCase
{
    private function globalOn(bool $on = true): void
    {
        $s = AiSetting::current();
        $s->fill(['enabled' => $on, 'assistant_enabled' => true, 'draft_enabled' => true, 'topics_enabled' => true, 'summary_enabled' => true])->save();
    }

    public function test_customer_of_enabled_org_gets_assistant_only(): void
    {
        $this->globalOn();
        $org = Organization::factory()->create();
        $org->forceFill(['ai_enabled' => true])->save();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson('/api/ai/capabilities')->assertOk()
            ->assertExactJson(['assistant' => true, 'draft' => false, 'summary' => false, 'topics' => false]);
    }

    public function test_customer_of_disabled_org_gets_nothing(): void
    {
        $this->globalOn();
        $org = Organization::factory()->create();
        $this->actingAsRole('custstaff', ['organization_id' => $org->id]);

        $this->getJson('/api/ai/capabilities')->assertOk()->assertJsonPath('assistant', false);
    }

    public function test_staff_never_gets_assistant_but_gets_staff_features_when_on(): void
    {
        $this->globalOn();
        $this->actingAsRole('viriyastaff');

        $this->getJson('/api/ai/capabilities')->assertOk()
            ->assertExactJson(['assistant' => false, 'draft' => true, 'summary' => true, 'topics' => true]);
    }

    public function test_everything_off_when_global_off(): void
    {
        $this->globalOn(false);
        $this->actingAsRole('superadmin');

        $this->getJson('/api/ai/capabilities')->assertOk()
            ->assertExactJson(['assistant' => false, 'draft' => false, 'summary' => false, 'topics' => false]);
    }

    public function test_requires_login(): void
    {
        $this->getJson('/api/ai/capabilities')->assertUnauthorized();
    }
}
