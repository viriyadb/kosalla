<?php

namespace Tests\Feature\Ai;

use App\Models\AiDocument;
use App\Models\AiDocumentEvent;
use App\Models\MasterProduct;
use Illuminate\Support\Facades\DB;
use Tests\Feature\ApiTestCase;

/** G4 tahap 2 Task 1: tabel dokumen sumber AI + pgvector. */
class AiDocumentSchemaTest extends ApiTestCase
{
    private function makeDoc(array $attrs = []): AiDocument
    {
        return AiDocument::create(array_merge([
            'master_product_id' => MasterProduct::factory()->create()->id,
            'original_name' => 'panduan.pdf',
            'mime' => 'application/pdf',
            'size' => 1024,
            'path' => 'ai-documents/1/v1/panduan.pdf',
        ], $attrs));
    }

    public function test_chunk_embedding_is_vector_with_configured_dim(): void
    {
        $type = DB::selectOne(
            "select format_type(atttypid, atttypmod) as t from pg_attribute where attrelid = 'ai_document_chunks'::regclass and attname = 'embedding'"
        )->t;

        $this->assertSame('vector(' . config('ai.embed_dim') . ')', $type);
    }

    public function test_document_defaults(): void
    {
        $doc = $this->makeDoc()->fresh();

        $this->assertSame('staff', $doc->audience);
        $this->assertSame('processing', $doc->status);
        $this->assertSame(1, $doc->version);
        $this->assertSame(0, $doc->active_version);
    }

    public function test_event_log_records_user_action_version(): void
    {
        $doc = $this->makeDoc();
        $user = $this->userWithRole('superadmin');

        AiDocumentEvent::log($doc, 'upload', $user->id, 1);

        $event = $doc->events()->sole();
        $this->assertSame('upload', $event->action);
        $this->assertSame($user->id, $event->user_id);
        $this->assertSame(1, $event->version);
        $this->assertNotNull($event->created_at);
    }

    public function test_deleting_document_soft_deletes_and_keeps_events(): void
    {
        $doc = $this->makeDoc();
        AiDocumentEvent::log($doc, 'upload', null, 1);

        $doc->delete();

        $this->assertTrue(AiDocument::withTrashed()->find($doc->id)->trashed());
        $this->assertNull(AiDocument::find($doc->id));
        $this->assertSame(1, AiDocumentEvent::where('ai_document_id', $doc->id)->count());
    }
}
