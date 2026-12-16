<?php

namespace App\Services\Ai;

use App\Jobs\ProcessAiDocument;
use App\Services\Ai\Contracts\EmbedClient;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Cari potongan dokumen AI yang paling mirip dengan pertanyaan (G4 §4.6).
 *
 * Cakupan: dokumen khusus organisasi (produk apa pun bila $productIds kosong) +
 * dokumen produk umum untuk $productIds. Audiens 'customer' hanya memakai dokumen
 * berlabel "Boleh dipakai untuk jawaban customer"; dokumen "Hanya untuk staf"
 * tidak pernah masuk jawaban customer. Hanya potongan versi aktif yang dipakai.
 */
class AiDocumentSearch
{
    public function __construct(private EmbedClient $embedder) {}

    /**
     * @param list<int> $productIds
     * @return list<array{document_id:int, name:string, page:int, content:string, similarity:float}>
     */
    public function search(string $query, ?int $organizationId, array $productIds, string $audience, ?int $k = null): array
    {
        if (!in_array($audience, ['staff', 'customer'], true)) {
            throw new InvalidArgumentException("Audiens tidak dikenal: {$audience}");
        }

        $productIds = array_values(array_map('intval', $productIds));
        if ($organizationId === null && $productIds === []) {
            return [];
        }

        $vector = ProcessAiDocument::vectorLiteral($this->embedder->embed([Redactor::redact($query)], 'query')[0] ?? []);

        $scope = [];
        $scopeBindings = [];
        if ($organizationId !== null) {
            $cond = 'd.organization_id = ?';
            $scopeBindings[] = $organizationId;
            if ($productIds !== []) {
                $cond .= ' and d.master_product_id in (' . $this->placeholders($productIds) . ')';
                array_push($scopeBindings, ...$productIds);
            }
            $scope[] = "({$cond})";
        }
        if ($productIds !== []) {
            $scope[] = '(d.organization_id is null and d.master_product_id in (' . $this->placeholders($productIds) . '))';
            array_push($scopeBindings, ...$productIds);
        }

        $audienceSql = $audience === 'customer' ? "and d.audience = 'customer'" : '';
        $min = (float) config('ai.min_similarity', 0.35);
        $limit = max(1, $k ?? (int) config('ai.top_k', 5));

        $rows = DB::select(
            'select c.ai_document_id, d.original_name, c.page, c.content, 1 - (c.embedding <=> ?::vector) as similarity
             from ai_document_chunks c
             join ai_documents d on d.id = c.ai_document_id
             where d.deleted_at is null
               and d.active_version > 0
               and c.version = d.active_version
               and (' . implode(' or ', $scope) . ")
               {$audienceSql}
               and 1 - (c.embedding <=> ?::vector) >= ?
             order by c.embedding <=> ?::vector
             limit ?",
            [$vector, ...$scopeBindings, $vector, $min, $vector, $limit]
        );

        return array_map(fn ($r) => [
            'document_id' => (int) $r->ai_document_id,
            'name' => (string) $r->original_name,
            'page' => (int) $r->page,
            'content' => (string) $r->content,
            'similarity' => (float) $r->similarity,
        ], $rows);
    }

    private function placeholders(array $values): string
    {
        return implode(',', array_fill(0, count($values), '?'));
    }
}
