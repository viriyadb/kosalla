<?php

namespace Tests\Feature\Ticket;

use App\Models\Contract;
use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/** Temuan E2E fase 2 (29 Des 2026): produk organisasi lain, balasan kosong, jenis file, pencarian. */
class E2eFindingsTest extends ApiTestCase
{
    private Organization $org;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake('local');
        Storage::fake('public');
        $this->org = Organization::factory()->create();
        Contract::factory()->create([
            'organization_id' => $this->org->id, 'status' => 'active',
            'start_date' => now()->subMonth(), 'end_date' => now()->addYear(),
        ]);
    }

    private function customer(): User
    {
        return $this->actingAsRole('custstaff', [
            'organization_id' => $this->org->id,
            'location_id' => Location::factory()->create(['organization_id' => $this->org->id])->id,
        ]);
    }

    public function test_product_of_other_organization_is_rejected(): void
    {
        $this->customer();
        $other = InventoryItem::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $own = InventoryItem::factory()->create(['organization_id' => $this->org->id]);
        $body = ['subject' => 'Uji', 'description_html' => '<p>x</p>'];

        $this->postJson('/api/portal/tickets', $body + ['inventory_item_id' => $other->id])
            ->assertStatus(422)->assertJsonValidationErrors('inventory_item_id');
        $this->assertSame(0, Ticket::where('organization_id', $this->org->id)->count());
        $this->postJson('/api/portal/tickets', $body + ['inventory_item_id' => $own->id])->assertStatus(201);
    }

    public function test_missing_detail_message_is_readable(): void
    {
        $this->customer();
        $this->postJson('/api/portal/tickets', ['subject' => 'Uji'])
            ->assertStatus(422)->assertJsonPath('errors.description_html.0', 'Detail masalah wajib diisi.');
    }

    public function test_empty_reply_is_rejected_but_file_or_image_only_is_allowed(): void
    {
        $ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'status' => 'open']);
        $this->customer();
        $url = "/api/tickets/{$ticket->id}/comments";

        foreach (['<p></p>', '<p>   </p><br>', "<p>&nbsp;\u{200B}</p>"] as $empty) {
            $this->postJson($url, ['body' => $empty])->assertStatus(422)->assertJsonValidationErrors('body');
        }
        $this->assertSame(0, TicketComment::where('ticket_id', $ticket->id)->count());

        $this->postJson($url, ['body' => '<p><img src="https://kosalla.test/a.png"></p>'])->assertStatus(201);
        $this->post($url, ['body' => '<p></p>', 'files' => [UploadedFile::fake()->create('log.pdf', 5, 'application/pdf')]],
            ['Accept' => 'application/json'])->assertStatus(201);
    }

    public function test_reply_rejects_program_files(): void
    {
        $ticket = Ticket::factory()->create(['organization_id' => $this->org->id, 'status' => 'open']);
        $this->customer();

        $this->post("/api/tickets/{$ticket->id}/comments", ['body' => '<p>cek</p>',
            'files' => [UploadedFile::fake()->create('pasang.exe', 5, 'application/x-msdownload')]],
            ['Accept' => 'application/json'])->assertStatus(422);
    }

    public function test_ticket_search_treats_percent_and_underscore_as_text(): void
    {
        $this->customer();
        foreach (['Disk 90% penuh', 'Kolom user_id hilang', 'Biasa saja'] as $s) {
            Ticket::factory()->create(['organization_id' => $this->org->id, 'subject' => $s]);
        }
        $find = fn (string $q) => collect($this->getJson('/api/portal/tickets?q=' . urlencode($q))->assertOk()->json('data'))
            ->pluck('subject')->all();

        $this->assertSame(['Disk 90% penuh'], $find('0%'));
        $this->assertSame(['Kolom user_id hilang'], $find('r_i'));
        $this->assertSame(['Biasa saja'], $find('biasa'));
    }
}
