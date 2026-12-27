<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\DB;

/**
 * Konteks jawaban Asisten untuk customer (G4 §4.2 langkah 3): artikel KB terbit +
 * potongan dokumen berlabel "Boleh dipakai untuk jawaban customer", terbatas pada
 * produk yang dipakai organisasi (inventory_items) atau dokumen khusus organisasinya.
 */
class AssistantContext
{
    public function __construct(private AiKbSearch $kb, private AiDocumentSearch $documents) {}

    /** @return list<int> */
    public function productIds(int $organizationId): array
    {
        return DB::table('inventory_items')
            ->where('organization_id', $organizationId)
            ->whereNotNull('master_product_id')
            ->distinct()
            ->orderBy('master_product_id')
            ->pluck('master_product_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /**
     * @return array{text:string, sources:list<array{type:string,title:string,page:?int}>}
     */
    public function build(string $question, int $organizationId): array
    {
        $productIds = $this->productIds($organizationId);
        $blocks = [];
        $sources = [];

        $k = AiKbSearch::wantsList($question) ? AiKbSearch::LIST_K : 3;
        foreach ($this->kb->search($question, $productIds, $k) as $a) {
            $blocks[] = "[Artikel KB: {$a['title']}]\n" . self::inert($a['content']);
            $sources[] = ['type' => 'kb', 'title' => $a['title'], 'page' => null];
        }
        foreach ($this->documents->search($question, $organizationId, $productIds, 'customer') as $d) {
            $blocks[] = "[Dokumen: {$d['name']}, hlm. {$d['page']}]\n" . self::inert($d['content']);
            $sources[] = ['type' => 'document', 'title' => $d['name'], 'page' => $d['page']];
        }

        if (self::aboutKosalla($question)) {
            $blocks[] = "[Panduan Kosalla]\n" . AssistantPrompts::KOSALLA_GUIDE;
            $sources[] = ['type' => 'panduan', 'title' => 'Panduan Kosalla', 'page' => null];
        }

        $unique = [];
        foreach ($sources as $s) {
            $unique[$s['type'] . '|' . $s['title'] . '|' . $s['page']] = $s;
        }

        return ['text' => implode("\n\n", $blocks), 'sources' => array_values($unique)];
    }

    /**
     * Pertanyaan seputar Kosalla sendiri (tiket, akun, password, kontak): tidak ada artikel KB
     * produk yang menjawabnya, jadi panduan portal disertakan ke Konteks.
     */
    public static function aboutKosalla(string $question): bool
    {
        return (bool) preg_match(
            '/\b(kosalla|tiket|ticket|portal|password|kata\s+sandi|sandi|login|log\s+in|akun|profil|lampir\w*|lampiran|telepon|telp|whatsapp|kontak|kontrak)\b/iu',
            $question
        );
    }

    /** Buang tag pembungkus prompt dari isi konteks supaya isi tidak bisa "keluar" dari <konteks>. */
    public static function inert(string $text): string
    {
        return preg_replace('/<\/?(konteks|percakapan|tiket)\b[^>]*>/i', '', $text);
    }
}
