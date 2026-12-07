<?php

namespace Tests\Feature\Ticket;

use App\Models\PendingUpload;
use App\Models\User;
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

    public function test_upload_rejects_disallowed_type(): void
    {
        $this->actingAsRole('custstaff');

        $this->upload(UploadedFile::fake()->create('installer.exe', 100, 'application/x-msdownload'))
            ->assertStatus(422)
            ->assertJsonValidationErrors('file');
    }

    public function test_upload_limited_to_10_pending_per_user(): void
    {
        $user = $this->actingAsRole('custstaff');
        for ($i = 0; $i < 10; $i++) {
            $this->pendingFor($user);
        }
        // pending milik user lain tidak ikut dihitung
        $this->pendingFor($this->userWithRole('custstaff'));

        $this->upload(UploadedFile::fake()->create('a.pdf', 10, 'application/pdf'))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Terlalu banyak lampiran yang belum dikirim. Kirim atau hapus dulu sebagian.');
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
