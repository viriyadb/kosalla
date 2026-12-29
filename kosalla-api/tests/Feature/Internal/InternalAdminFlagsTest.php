<?php

namespace Tests\Feature\Internal;

use App\Models\MasterProduct;
use App\Models\TeamGroup;
use Tests\Feature\ApiTestCase;

/** Admin menandai produk internal Viriya & satu tim tujuan tiket internal. */
class InternalAdminFlagsTest extends ApiTestCase
{
    public function test_admin_menandai_produk_internal(): void
    {
        $this->actingAsRole('superadmin');
        $p = MasterProduct::factory()->create();

        $this->putJson("/api/admin/master-products/{$p->id}", ['is_internal_product' => true])->assertOk();
        $this->assertTrue((bool) $p->fresh()->is_internal_product);

        $this->postJson('/api/admin/master-products', [
            'name' => 'SATI Baru', 'product_type' => 'software', 'is_internal_product' => true,
        ])->assertCreated()->assertJsonPath('is_internal_product', true);
    }

    public function test_tim_tujuan_hanya_satu(): void
    {
        $this->actingAsRole('superadmin');
        $a = TeamGroup::factory()->create(['is_internal_target' => true]);
        $b = TeamGroup::factory()->create();

        $this->putJson("/api/admin/team-groups/{$b->id}", ['is_internal_target' => true])
            ->assertOk()->assertJsonPath('is_internal_target', true);

        $this->assertFalse((bool) $a->fresh()->is_internal_target);
        $this->assertTrue((bool) $b->fresh()->is_internal_target);
        $this->assertSame(1, TeamGroup::where('is_internal_target', true)->count());
    }

    public function test_tim_baru_sebagai_tujuan_melepas_yang_lama(): void
    {
        $this->actingAsRole('superadmin');
        $a = TeamGroup::factory()->create(['is_internal_target' => true]);

        $this->postJson('/api/admin/team-groups', [
            'name' => 'RND', 'code' => 'rnd-uji', 'is_internal_target' => true,
        ])->assertCreated();

        $this->assertFalse((bool) $a->fresh()->is_internal_target);
        $this->assertSame(1, TeamGroup::where('is_internal_target', true)->count());
    }
}
