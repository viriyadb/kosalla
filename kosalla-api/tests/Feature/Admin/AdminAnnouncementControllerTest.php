<?php

namespace Tests\Feature\Admin;

use App\Models\MasterProduct;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

class AdminAnnouncementControllerTest extends ApiTestCase
{
    /**
     * Insert a kb_announcements row directly (no model/factory exists for it).
     */
    private function makeAnnouncement(array $overrides = []): int
    {
        $creator = User::factory()->create();
        $now = now();

        return DB::table('kb_announcements')->insertGetId(array_merge([
            'scope'        => 'global',
            'product_id'   => null,
            'title'        => 'Seeded Announcement',
            'body_html'    => '<p>Seeded body</p>',
            'status'       => 'published',
            'starts_at'    => null,
            'ends_at'      => null,
            'reviewed_at'  => null,
            'published_at' => $now,
            'reviewed_by'  => null,
            'published_by' => $creator->id,
            'created_by'   => $creator->id,
            'created_at'   => $now,
            'updated_at'   => $now,
        ], $overrides));
    }

    public function test_guest_cannot_list_announcements(): void
    {
        $this->getJson('/api/admin/announcements')->assertStatus(401);
    }

    public function test_guest_cannot_store_announcement(): void
    {
        $this->postJson('/api/admin/announcements', [])->assertStatus(401);
    }

    public function test_index_returns_paginated_announcements(): void
    {
        $this->actingAsRole('superadmin');

        $this->makeAnnouncement(['title' => 'Alpha Announcement']);
        $this->makeAnnouncement(['title' => 'Beta Announcement']);

        $this->getJson('/api/admin/announcements')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [['id', 'scope', 'title', 'body_html', 'status', 'published_at']],
                'current_page',
                'total',
            ])
            ->assertJsonFragment(['title' => 'Alpha Announcement']);
    }

    public function test_index_filters_by_scope(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();
        $this->makeAnnouncement(['title' => 'Global One', 'scope' => 'global', 'product_id' => null]);
        $this->makeAnnouncement(['title' => 'Product One', 'scope' => 'product', 'product_id' => $product->id]);

        $this->getJson('/api/admin/announcements?scope=global')
            ->assertOk()
            ->assertJsonFragment(['title' => 'Global One'])
            ->assertJsonMissing(['title' => 'Product One']);
    }

    public function test_store_creates_global_announcement(): void
    {
        $this->actingAsRole('superadmin');

        $res = $this->postJson('/api/admin/announcements', [
            'title'     => 'New Global Announcement',
            'body_html' => '<p>Hello world</p>',
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('message', 'OK')
            ->assertJsonStructure(['id', 'message']);

        $this->assertDatabaseHas('kb_announcements', [
            'id'     => $res->json('id'),
            'title'  => 'New Global Announcement',
            'scope'  => 'global',
            'status' => 'published',
        ]);
    }

    public function test_store_creates_product_scoped_announcement(): void
    {
        $this->actingAsRole('superadmin');

        $product = MasterProduct::factory()->create();

        $res = $this->postJson('/api/admin/announcements', [
            'scope'      => 'product',
            'product_id' => $product->id,
            'title'      => 'Product Scoped',
            'body_html'  => '<p>Body</p>',
        ]);

        $res->assertStatus(201);

        $this->assertDatabaseHas('kb_announcements', [
            'id'         => $res->json('id'),
            'scope'      => 'product',
            'product_id' => $product->id,
        ]);
    }

    public function test_store_validation_error_when_title_and_body_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/announcements', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'body_html']);
    }

    public function test_store_rejects_invalid_product_id(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/announcements', [
            'title'      => 'Bad Product',
            'body_html'  => '<p>Body</p>',
            'product_id' => 999999,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['product_id']);
    }

    public function test_show_returns_announcement(): void
    {
        $this->actingAsRole('superadmin');

        $id = $this->makeAnnouncement(['title' => 'Show Me']);

        $this->getJson("/api/admin/announcements/{$id}")
            ->assertOk()
            ->assertJsonPath('id', $id)
            ->assertJsonPath('title', 'Show Me');
    }

    public function test_show_returns_404_when_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->getJson('/api/admin/announcements/999999')
            ->assertStatus(404)
            ->assertJsonPath('message', 'Announcement tidak ditemukan');
    }

    public function test_update_changes_announcement(): void
    {
        $this->actingAsRole('superadmin');

        $id = $this->makeAnnouncement(['title' => 'Old Title']);

        $this->putJson("/api/admin/announcements/{$id}", [
            'title' => 'Updated Title',
        ])->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseHas('kb_announcements', [
            'id'    => $id,
            'title' => 'Updated Title',
        ]);
    }

    public function test_update_returns_404_when_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->putJson('/api/admin/announcements/999999', [
            'title' => 'X',
        ])->assertStatus(404);
    }

    public function test_destroy_deletes_announcement(): void
    {
        $this->actingAsRole('superadmin');

        $id = $this->makeAnnouncement();

        $this->deleteJson("/api/admin/announcements/{$id}")
            ->assertOk()
            ->assertJsonPath('message', 'OK');

        $this->assertDatabaseMissing('kb_announcements', ['id' => $id]);
    }

    public function test_destroy_returns_404_when_missing(): void
    {
        $this->actingAsRole('superadmin');

        $this->deleteJson('/api/admin/announcements/999999')
            ->assertStatus(404);
    }
}
