<?php

namespace Tests\Feature\Portal;

use App\Models\Ticket;
use App\Models\TicketComment;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;
use Tests\Feature\Penugasan\PenugasanFixtures;

/** Redesign portal (SPEC 2026-12-18 §6.2/§7.3): ringkasan beranda customer. */
class PortalHomeCustomerTest extends ApiTestCase
{
    use PenugasanFixtures;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_ringkasan_beranda_customer(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-18 03:00:00', 'UTC'));
        [$org, $location] = $this->orgWithContract();
        $team = $this->division($org);
        $andi = $this->member($team, 'engineer-staff', ['name' => 'Andi Engineer']);
        $item = $this->productFor($org, $team);
        $cust = $this->customer($org, $location);
        $cust->forceFill(['name' => 'Budi Santoso'])->save();

        $t1 = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'assigned_to' => $andi->id, 'subject' => 'Koneksi putus', 'created_at' => now()->subHours(3)]);
        TicketComment::create(['ticket_id' => $t1->id, 'user_id' => $andi->id, 'body' => 'Kami cek', 'is_internal' => false])
            ->forceFill(['created_at' => now()->subHours(3)->addMinutes(30)])->save();
        $t2 = Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'subject' => 'Login error', 'created_at' => now()->subMinutes(12)]);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'closed', 'closed_at' => now()->subDays(2), 'created_at' => now()->subDays(5)]);
        Ticket::factory()->create(['organization_id' => $org->id, 'created_by' => $cust->id, 'status' => 'open', 'is_internal' => true, 'ticket_number' => 'INT-20261218-0001']);
        DB::table('kb_articles')->insert([
            'product_id' => $item->master_product_id, 'title' => 'Reset password user database', 'slug' => 'reset-' . Str::random(5),
            'body_html' => '<p>x</p>', 'status' => 'published', 'created_by' => $andi->id, 'published_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        Sanctum::actingAs($cust);
        $res = $this->getJson('/api/portal/home/customer')->assertOk();

        $res->assertJsonPath('first_name', 'Budi')
            ->assertJsonPath('running_count', 2)
            ->assertJsonPath('done_this_month', 1)
            ->assertJsonPath('avg_first_response_minutes', 30)
            ->assertJsonPath('articles.0.title', 'Reset password user database');
        $rows = collect($res->json('running'))->keyBy('id');
        $this->assertSame('dikerjakan', $rows[$t1->id]['stage']);
        $this->assertSame('Andi Engineer', $rows[$t1->id]['last_actor_name']);
        $this->assertSame('viriya', $rows[$t1->id]['last_actor_side']);
        $this->assertSame('diterima', $rows[$t2->id]['stage']);
        $this->assertNull($rows[$t2->id]['last_actor_side']);
        $this->assertStringNotContainsString('INT-', json_encode($res->json()));
    }

    public function test_organisasi_tanpa_tiket(): void
    {
        [$org, $location] = $this->orgWithContract();
        Sanctum::actingAs($this->customer($org, $location));

        $this->getJson('/api/portal/home/customer')->assertOk()
            ->assertJsonPath('running', [])
            ->assertJsonPath('running_count', 0)
            ->assertJsonPath('avg_first_response_minutes', null)
            ->assertJsonPath('articles', []);
    }

    public function test_staf_tidak_boleh(): void
    {
        Sanctum::actingAs($this->userWithRole('viriyastaff'));
        $this->getJson('/api/portal/home/customer')->assertForbidden();
    }
}
