<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/** Revisi pasca-E2E R3: memindahkan lampiran lama dari disk public ke disk privat. */
class MakeAttachmentsPrivateTest extends ApiTestCase
{
    private function attach(Ticket $t, User $u, string $name): string
    {
        $path = "tickets/{$t->id}/attachments/{$name}";
        TicketAttachment::factory()->create(['ticket_id' => $t->id, 'ticket_comment_id' => null, 'uploaded_by' => $u->id, 'path' => $path]);

        return $path;
    }

    public function test_moves_old_files_and_is_safe_to_run_twice(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $u = $this->userWithRole('superadmin');
        $t = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);

        $a = $this->attach($t, $u, 'a.pdf');
        $b = $this->attach($t, $u, 'b.pdf');
        $c = $this->attach($t, $u, 'c.pdf');
        $this->attach($t, $u, 'hilang.pdf');
        Storage::disk('public')->put($a, 'isi-a');
        Storage::disk('public')->put($b, 'isi-b');
        Storage::disk(TicketAttachment::DISK)->put($c, 'isi-c');

        $this->artisan('attachments:make-private')
            ->expectsOutput('Dipindah: 2 · Sudah privat: 1 · Tidak ditemukan: 1')
            ->assertSuccessful();

        foreach ([$a => 'isi-a', $b => 'isi-b', $c => 'isi-c'] as $path => $content) {
            Storage::disk(TicketAttachment::DISK)->assertExists($path);
            $this->assertSame($content, Storage::disk(TicketAttachment::DISK)->get($path));
            Storage::disk('public')->assertMissing($path);
        }

        $this->artisan('attachments:make-private')
            ->expectsOutput('Dipindah: 0 · Sudah privat: 3 · Tidak ditemukan: 1')
            ->assertSuccessful();
        Storage::disk(TicketAttachment::DISK)->assertExists($a);
    }

    public function test_leftover_public_copy_of_a_private_file_is_cleaned_up(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $u = $this->userWithRole('superadmin');
        $t = Ticket::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        $p = $this->attach($t, $u, 'ganda.pdf');
        Storage::disk('public')->put($p, 'sama');
        Storage::disk(TicketAttachment::DISK)->put($p, 'sama');

        $this->artisan('attachments:make-private')
            ->expectsOutput('Dipindah: 0 · Sudah privat: 1 · Tidak ditemukan: 0')
            ->assertSuccessful();
        Storage::disk('public')->assertMissing($p);
        Storage::disk(TicketAttachment::DISK)->assertExists($p);
    }
}
