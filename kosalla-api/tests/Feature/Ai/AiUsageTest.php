<?php

namespace Tests\Feature\Ai;

use App\Models\AiUsageDaily;
use App\Models\Organization;
use App\Services\Ai\AiUsage;
use Illuminate\Support\Carbon;
use Tests\Feature\ApiTestCase;

/** G4 tahap 1 Task 4: hitungan pemakaian per hari × organisasi × fitur, tanpa isi. */
class AiUsageTest extends ApiTestCase
{
    public function test_record_increments_per_day_org_feature(): void
    {
        $org = Organization::factory()->create();
        $usage = app(AiUsage::class);

        $usage->record($org->id, 'assistant');
        $usage->record($org->id, 'assistant');
        $usage->record($org->id, 'assistant', true);
        $usage->record($org->id, 'draft');

        $row = AiUsageDaily::where(['organization_id' => $org->id, 'feature' => 'assistant'])->sole();
        $this->assertSame(3, $row->count);
        $this->assertSame(1, $row->unanswered);
        $this->assertSame(1, AiUsageDaily::where(['organization_id' => $org->id, 'feature' => 'draft'])->sole()->count);
    }

    public function test_record_uses_jakarta_date(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-15 18:30:00', 'UTC')); // 16 Des 01.30 WIB
        $org = Organization::factory()->create();

        app(AiUsage::class)->record($org->id, 'summary');

        $this->assertSame('2026-12-16', AiUsageDaily::where('organization_id', $org->id)->sole()->date->toDateString());
        Carbon::setTestNow();
    }
}
