<?php

namespace Tests\Feature\Ticket;

use App\Models\PendingUpload;
use App\Models\User;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/**
 * uploads:purge-pending — bersihkan lampiran sementara yang tidak jadi dikirim.
 */
class PurgePendingUploadsTest extends ApiTestCase
{
    private function pendingFor(User $user, int $hoursAgo): PendingUpload
    {
        $path = "pending-uploads/{$user->id}/" . uniqid() . '.pdf';
        Storage::disk('local')->put($path, 'isi');

        $row = PendingUpload::create([
            'user_id' => $user->id,
            'original_name' => 'a.pdf',
            'path' => $path,
            'mime_type' => 'application/pdf',
            'size' => 3,
        ]);
        $row->forceFill(['created_at' => now()->subHours($hoursAgo)])->save();

        return $row;
    }

    public function test_purges_uploads_older_than_24_hours_with_files(): void
    {
        Storage::fake('local');
        $user = $this->userWithRole('custstaff');
        $old = $this->pendingFor($user, 25);
        $fresh = $this->pendingFor($user, 1);

        $this->artisan('uploads:purge-pending')
            ->expectsOutput('Lampiran sementara dihapus: 1')
            ->assertExitCode(0);

        $this->assertNull(PendingUpload::find($old->id));
        Storage::disk('local')->assertMissing($old->path);
        $this->assertNotNull(PendingUpload::find($fresh->id));
        Storage::disk('local')->assertExists($fresh->path);
    }

    public function test_hours_option(): void
    {
        Storage::fake('local');
        $user = $this->userWithRole('custstaff');
        $row = $this->pendingFor($user, 3);

        $this->artisan('uploads:purge-pending', ['--hours' => 2])->assertExitCode(0);

        $this->assertNull(PendingUpload::find($row->id));
    }

    public function test_command_is_scheduled_hourly(): void
    {
        $events = collect(app(Schedule::class)->events())
            ->filter(fn ($e) => str_contains((string) $e->command, 'uploads:purge-pending'));

        $this->assertCount(1, $events);
        $this->assertSame('0 * * * *', $events->first()->expression);
        // Satu jalan sekali: run berikutnya tidak menumpuk kalau yang lama belum selesai.
        $this->assertTrue($events->first()->withoutOverlapping);
    }
}
