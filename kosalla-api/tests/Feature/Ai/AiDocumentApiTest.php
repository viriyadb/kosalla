<?php

namespace Tests\Feature\Ai;

use App\Models\AiDocument;
use App\Models\MasterProduct;
use App\Models\TeamGroup;
use App\Models\User;
use App\Services\Ai\AiDocumentStore;
use App\Services\Ai\Fake\FakeDocumentReader;
use App\Services\Ai\Fake\FakeEmbedClient;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\ApiTestCase;

/** G4 tahap 2 Task 6: API dokumen sumber AI. */
class AiDocumentApiTest extends ApiTestCase
{
    private TeamGroup $teamX;
    private MasterProduct $productX;
    private MasterProduct $productY;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        app(FakeDocumentReader::class)->fail = false;
        app(FakeDocumentReader::class)->pages = [['page' => 1, 'text' => 'Isi.'], ['page' => 3, 'text' => 'Akhir.']];
        app(FakeEmbedClient::class)->fail = false;
        $this->teamX = TeamGroup::factory()->create();
        $teamY = TeamGroup::factory()->create();
        $this->productX = MasterProduct::factory()->create(['name' => 'Produk X', 'team_group_id' => $this->teamX->id]);
        $this->productY = MasterProduct::factory()->create(['team_group_id' => $teamY->id]);
    }

    private function member(string $role, array $attrs = []): User
    {
        $user = $this->userWithRole('viriyastaff', $attrs);
        $user->teamGroups()->attach($this->teamX->id, ['role' => $role, 'is_active' => true]);
        Sanctum::actingAs($user);

        return $user;
    }

    private function pdf(string $name = 'Panduan.pdf', int $kb = 100): UploadedFile
    {
        return UploadedFile::fake()->create($name, $kb, 'application/pdf');
    }

    private function existing(MasterProduct $product, string $status = 'ready'): AiDocument
    {
        $doc = app(AiDocumentStore::class)->create($this->pdf(), $product->id, null, 'staff', $this->userWithRole('superadmin'));
        if ($status === 'failed') {
            $doc->update(['status' => 'failed', 'error' => 'x']);
        }

        return $doc->fresh();
    }

    public function test_customer_gets_403_everywhere(): void
    {
        $doc = $this->existing($this->productX);
        $this->actingAsRole('custstaff');

        $this->getJson('/api/ai-documents')->assertForbidden();
        $this->getJson('/api/ai-documents/options')->assertForbidden();
        $this->getJson("/api/ai-documents/{$doc->id}")->assertForbidden();
        $this->postJson('/api/ai-documents', ['master_product_id' => $this->productX->id, 'file' => $this->pdf()])->assertForbidden();
        $this->deleteJson("/api/ai-documents/{$doc->id}")->assertForbidden();
    }

    public function test_engineer_lists_team_documents_but_cannot_upload_or_delete(): void
    {
        $doc = $this->existing($this->productX);
        $this->member('engineer-staff');

        $res = $this->getJson('/api/ai-documents')->assertOk();
        $res->assertJsonPath('can_manage', false)->assertJsonPath('data.0.id', $doc->id)->assertJsonPath('data.0.can_manage', false);

        $this->getJson('/api/ai-documents/options')->assertForbidden();
        $this->postJson('/api/ai-documents', ['master_product_id' => $this->productX->id, 'file' => $this->pdf()])->assertForbidden();
        $this->postJson("/api/ai-documents/{$doc->id}/versions", ['file' => $this->pdf()])->assertForbidden();
        $this->deleteJson("/api/ai-documents/{$doc->id}")->assertForbidden();
    }

    public function test_lead_uploads_for_own_product_and_gets_processing_row(): void
    {
        $lead = $this->member('team-lead', ['name' => 'Lead Uji']);

        $res = $this->postJson('/api/ai-documents', ['master_product_id' => $this->productX->id, 'file' => $this->pdf()])
            ->assertCreated();

        $res->assertJsonPath('name', 'Panduan.pdf')
            ->assertJsonPath('audience', 'staff')
            ->assertJsonPath('product.name', 'Produk X')
            ->assertJsonPath('organization', null)
            ->assertJsonPath('uploaded_by', 'Lead Uji')
            ->assertJsonPath('can_manage', true);
        $doc = AiDocument::findOrFail($res->json('id'));
        $this->assertSame('ready', $doc->status);
        $this->assertSame(3, $doc->pages);
        $this->assertSame($lead->id, $doc->uploaded_by);
    }

    public function test_lead_cannot_upload_for_other_team_product(): void
    {
        $this->member('team-lead');

        $this->postJson('/api/ai-documents', ['master_product_id' => $this->productY->id, 'file' => $this->pdf()])
            ->assertForbidden()
            ->assertJsonPath('message', 'Anda tidak berhak mengelola dokumen untuk produk/organisasi ini.');
        $this->assertSame(0, AiDocument::count());
    }

    public function test_validation_rejects_wrong_type_and_oversize(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/ai-documents', [
            'master_product_id' => $this->productX->id,
            'file' => UploadedFile::fake()->create('virus.exe', 10, 'application/x-msdownload'),
        ])->assertStatus(422)->assertJsonPath('errors.file.0', 'Format file harus PDF, DOCX, PPTX, XLSX, PNG, atau JPG.');

        $this->postJson('/api/ai-documents', [
            'master_product_id' => $this->productX->id,
            'file' => $this->pdf('besar.pdf', 51201),
        ])->assertStatus(422)->assertJsonPath('errors.file.0', 'Ukuran file maksimal 50 MB.');

        $this->postJson('/api/ai-documents', [
            'master_product_id' => $this->productX->id, 'audience' => 'publik', 'file' => $this->pdf(),
        ])->assertStatus(422)->assertJsonValidationErrors(['audience']);
    }

    public function test_replace_version_increments_and_logs_event(): void
    {
        $doc = $this->existing($this->productX);
        $this->member('engineer-manager');

        $this->postJson("/api/ai-documents/{$doc->id}/versions", ['file' => $this->pdf('Panduan v2.pdf')])
            ->assertOk()
            ->assertJsonPath('version', 2)
            ->assertJsonPath('name', 'Panduan v2.pdf');

        $this->assertTrue($doc->events()->where('action', 'new_version')->where('version', 2)->exists());
    }

    public function test_retry_only_when_failed(): void
    {
        $ready = $this->existing($this->productX);
        $failed = $this->existing($this->productX, 'failed');
        $this->actingAsRole('superadmin');

        $this->postJson("/api/ai-documents/{$ready->id}/retry")->assertStatus(422);
        $this->postJson("/api/ai-documents/{$failed->id}/retry")->assertOk()->assertJsonPath('status', 'ready');
    }

    public function test_delete_hides_document_from_list(): void
    {
        $doc = $this->existing($this->productX);
        $this->actingAsRole('superadmin');

        $this->deleteJson("/api/ai-documents/{$doc->id}")->assertNoContent();

        $this->assertNotContains($doc->id, collect($this->getJson('/api/ai-documents')->json('data'))->pluck('id')->all());
        $this->getJson("/api/ai-documents/{$doc->id}")->assertNotFound();
    }

    public function test_document_outside_visibility_returns_404(): void
    {
        $doc = $this->existing($this->productY);
        $this->member('team-lead');

        $this->getJson("/api/ai-documents/{$doc->id}")->assertNotFound();
        $this->deleteJson("/api/ai-documents/{$doc->id}")->assertNotFound();
        $this->assertNull($doc->fresh()->deleted_at);
    }

    public function test_show_includes_events_with_user_names(): void
    {
        $this->actingAsRole('superadmin', ['name' => 'Admin Uji']);
        $id = $this->postJson('/api/ai-documents', ['master_product_id' => $this->productX->id, 'file' => $this->pdf()])->json('id');

        $events = $this->getJson("/api/ai-documents/{$id}")->assertOk()->json('events');

        $this->assertSame(['ready', 'upload'], array_column($events, 'action'));
        $this->assertSame('Admin Uji', $events[1]['by']);
        $this->assertNull($events[0]['by']);
    }

    public function test_options_for_lead_and_me_flag(): void
    {
        $this->member('team-lead');

        $this->getJson('/api/ai-documents/options')->assertOk()
            ->assertJsonPath('products', [['id' => $this->productX->id, 'name' => 'Produk X']]);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.can_manage_ai_documents', true);

        $this->member('engineer-staff');
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.can_manage_ai_documents', false);
    }
}
