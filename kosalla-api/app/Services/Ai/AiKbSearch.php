<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\DB;

/**
 * Cari artikel KB terbit untuk konteks Asisten (G4 §4.2, Ruling R3): full-text
 * Postgres konfigurasi `simple`, kata pertanyaan digabung OR, diurutkan ts_rank.
 * Judul berbobot lebih tinggi dari isi.
 */
class AiKbSearch
{
    public const CONTENT_CHARS = 1500;

    private const MAX_WORDS = 12;

    /**
     * @param list<int> $productIds
     * @return list<array{article_id:int,title:string,content:string}>
     */
    public function search(string $query, array $productIds, int $k = 3): array
    {
        $productIds = array_values(array_map('intval', $productIds));
        $words = self::words($query);
        if ($productIds === [] || $words === []) {
            return [];
        }

        $in = implode(',', array_fill(0, count($productIds), '?'));
        $doc = "setweight(to_tsvector('simple', coalesce(a.title, '')), 'A') || "
            . "setweight(to_tsvector('simple', regexp_replace(coalesce(a.body_html, ''), '<[^>]+>', ' ', 'g')), 'B')";

        $rows = DB::select(
            "select a.id, a.title, a.body_html, ts_rank({$doc}, q) as rank
             from kb_articles a, to_tsquery('simple', ?) q
             where a.status = 'published'
               and a.product_id in ({$in})
               and ({$doc}) @@ q
             order by rank desc, a.id desc
             limit ?",
            [implode(' | ', $words), ...$productIds, max(1, $k)]
        );

        return array_map(fn ($r) => [
            'article_id' => (int) $r->id,
            'title' => (string) $r->title,
            'content' => self::plain((string) $r->body_html),
        ], $rows);
    }

    /** Kata huruf/angka ≥ 3 karakter, huruf kecil, unik, maksimal 12. */
    private static function words(string $query): array
    {
        $parts = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($query), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $parts = array_filter($parts, fn ($w) => mb_strlen($w) >= 3);

        return array_slice(array_values(array_unique($parts)), 0, self::MAX_WORDS);
    }

    private static function plain(string $html): string
    {
        $text = html_entity_decode(preg_replace('/<[^>]+>/', ' ', $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return mb_substr(trim(preg_replace('/\s+/u', ' ', $text)), 0, self::CONTENT_CHARS);
    }
}
