<?php

namespace Tests\Feature\Ticket;

use App\Models\PendingUpload;
use App\Models\User;
use App\Services\PendingUploadService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\ApiTestCase;

/**
 * POST /api/uploads dan DELETE /api/uploads/{id}:
 * lampiran sementara (fitur 8 Persentase upload).
 */
class PendingUploadControllerTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
    }

    private function upload(UploadedFile $file)
    {
        return $this->post('/api/uploads', ['file' => $file], ['Accept' => 'application/json']);
    }

    private function pendingFor(User $user, string $name = 'a.pdf'): PendingUpload
    {
        $path = "pending-uploads/{$user->id}/" . uniqid() . '.pdf';
        Storage::disk('local')->put($path, 'isi');

        return PendingUpload::create([
            'user_id' => $user->id,
            'original_name' => $name,
            'path' => $path,
            'mime_type' => 'application/pdf',
            'size' => 3,
        ]);
    }

    public function test_guest_cannot_upload(): void
    {
        $this->postJson('/api/uploads', [])->assertStatus(401);
    }

    public function test_upload_stores_file_privately_and_returns_id(): void
    {
        $user = $this->actingAsRole('custstaff');

        $res = $this->upload(UploadedFile::fake()->create('log-aplikasi.zip', 500, 'application/zip'))
            ->assertStatus(201)
            ->assertJsonPath('upload.original_name', 'log-aplikasi.zip')
            ->assertJsonPath('upload.size', 500 * 1024)
            ->assertJsonStructure(['upload' => ['id', 'original_name', 'size', 'mime_type']]);

        $row = PendingUpload::findOrFail($res->json('upload.id'));
        $this->assertSame($user->id, (int) $row->user_id);
        $this->assertStringStartsWith("pending-uploads/{$user->id}/", $row->path);
        Storage::disk('local')->assertExists($row->path);
        Storage::disk('public')->assertMissing($row->path);
    }

    public function test_upload_rejects_file_over_10_mb(): void
    {
        $this->actingAsRole('custstaff');

        $this->upload(UploadedFile::fake()->create('dump.zip', 10241, 'application/zip'))
            ->assertStatus(422)
            ->assertJsonValidationErrors('file');

        $this->assertSame(0, PendingUpload::count());
    }

    public function test_upload_cut_off_by_the_server_php_limit_gets_a_clear_message(): void
    {
        $this->actingAsRole('custstaff');
        $tmp = tempnam(sys_get_temp_dir(), 'up');
        file_put_contents($tmp, 'x');
        // upload_max_filesize PHP lebih kecil dari 10 MB: PHP menolak sebelum Laravel.
        $file = new UploadedFile($tmp, 'laporan.pdf', 'application/pdf', UPLOAD_ERR_INI_SIZE, true);

        $this->upload($file)
            ->assertStatus(422)
            ->assertJsonPath('errors.file.0', 'File gagal diunggah karena melebihi batas ukuran di server. Hubungi admin Viriya.');
    }

    public function test_size_and_type_errors_are_in_indonesian(): void
    {
        $this->actingAsRole('custstaff');

        $this->upload(UploadedFile::fake()->create('dump.zip', 10241, 'application/zip'))
            ->assertJsonPath('errors.file.0', 'Ukuran file maksimal 10 MB.');
        $this->upload(UploadedFile::fake()->create('installer.exe', 100, 'application/x-msdownload'))
            ->assertJsonPath('errors.file.0', 'Jenis file tidak diizinkan.');
    }

    public function test_upload_rejects_disallowed_type(): void
    {
        $this->actingAsRole('custstaff');

        $this->upload(UploadedFile::fake()->create('installer.exe', 100, 'application/x-msdownload'))
            ->assertStatus(422)
            ->assertJsonValidationErrors('file');
    }

    public function test_upload_over_limit_evicts_oldest_pending_of_that_user(): void
    {
        $this->assertSame(20, PendingUploadService::MAX_PENDING_PER_USER);

        $user = $this->actingAsRole('custstaff');
        $rows = [];
        for ($i = 0; $i < PendingUploadService::MAX_PENDING_PER_USER; $i++) {
            $row = $this->pendingFor($user);
            $row->forceFill(['created_at' => now()->subMinutes(100 - $i)])->save();
            $rows[] = $row;
        }
        // pending milik user lain tidak ikut dihitung dan tidak ikut dihapus
        $foreign = $this->pendingFor($this->userWithRole('custstaff'));
        $foreign->forceFill(['created_at' => now()->subDays(1)->addMinute()])->save();

        $res = $this->upload(UploadedFile::fake()->create('baru.pdf', 10, 'application/pdf'))
            ->assertStatus(201);

        $this->assertSame(PendingUploadService::MAX_PENDING_PER_USER, PendingUpload::where('user_id', $user->id)->count());
        // yang tertua dibuang (baris + file), sisanya utuh
        $this->assertNull(PendingUpload::find($rows[0]->id));
        Storage::disk('local')->assertMissing($rows[0]->path);
        $this->assertNotNull(PendingUpload::find($rows[1]->id));
        Storage::disk('local')->assertExists($rows[1]->path);
        $this->assertNotNull(PendingUpload::find($res->json('upload.id')));
        $this->assertNotNull(PendingUpload::find($foreign->id));
        Storage::disk('local')->assertExists($foreign->path);
    }

    public function test_long_original_name_is_truncated_keeping_extension(): void
    {
        $this->actingAsRole('custstaff');
        $name = str_repeat('laporan-bulanan-', 20) . 'akhir.pdf'; // > 255 karakter

        $res = $this->upload(UploadedFile::fake()->create($name, 10, 'application/pdf'))
            ->assertStatus(201);

        $stored = $res->json('upload.original_name');
        $this->assertSame(255, mb_strlen($stored));
        $this->assertStringEndsWith('.pdf', $stored);
        $this->assertStringStartsWith('laporan-bulanan-laporan-bulanan-', $stored);
    }

    public function test_stored_file_is_removed_when_insert_fails(): void
    {
        $this->actingAsRole('custstaff');
        PendingUpload::creating(function () {
            throw new \RuntimeException('insert gagal');
        });

        try {
            $this->upload(UploadedFile::fake()->create('a.pdf', 10, 'application/pdf'))
                ->assertStatus(500);
        } finally {
            PendingUpload::flushEventListeners();
        }

        $this->assertSame(0, PendingUpload::count());
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_upload_is_throttled_60_per_minute(): void
    {
        $this->actingAsRole('custstaff');

        for ($i = 0; $i < 60; $i++) {
            $this->postJson('/api/uploads', [])->assertStatus(422);
        }

        $this->postJson('/api/uploads', [])->assertStatus(429);
    }

    public function test_owner_can_delete_pending_upload(): void
    {
        $user = $this->actingAsRole('custstaff');
        $row = $this->pendingFor($user);

        $this->deleteJson("/api/uploads/{$row->id}")->assertStatus(204);

        $this->assertNull(PendingUpload::find($row->id));
        Storage::disk('local')->assertMissing($row->path);
    }

    public function test_other_user_cannot_delete_pending_upload(): void
    {
        $owner = $this->userWithRole('custstaff');
        $row = $this->pendingFor($owner);

        $this->actingAsRole('superadmin');

        $this->deleteJson("/api/uploads/{$row->id}")->assertStatus(404);

        $this->assertNotNull(PendingUpload::find($row->id));
        Storage::disk('local')->assertExists($row->path);
    }
}
