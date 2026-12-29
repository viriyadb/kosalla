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

    /** Jumlah artikel untuk pertanyaan yang meminta daftar (bawaan pencarian: 3). */
    public const LIST_K = 8;

    private const MAX_WORDS = 12;

    /** Artikel dipakai bila cocok ≥ 40% kata penting pertanyaan (minimal 2 kata bila ada ≥ 2). */
    private const MIN_COVERAGE = 0.4;

    /**
     * Kata umum/sapaan yang tidak menentukan topik: tanpa daftar ini, artikel apa pun
     * yang memuat "saat" atau "saya" ikut terpilih sebagai sumber.
     */
    private const STOPWORDS = [
        'yang', 'dan', 'atau', 'untuk', 'dengan', 'dari', 'pada', 'dalam', 'karena', 'saat', 'ketika', 'setelah',
        'sebelum', 'sudah', 'belum', 'tidak', 'bisa', 'tapi', 'juga', 'lagi', 'masih', 'akan', 'agar', 'supaya',
        'ini', 'itu', 'ada', 'apa', 'apakah', 'bagaimana', 'gimana', 'kenapa', 'mengapa', 'kapan', 'dimana', 'mana',
        'cara', 'tolong', 'mohon', 'minta', 'saya', 'kami', 'kita', 'anda', 'gua', 'gue', 'aku', 'kamu', 'dia',
        'katanya', 'kata', 'dong', 'deh', 'sih', 'nih', 'kok', 'yah', 'lalu', 'terus', 'kalau', 'kalo', 'jika',
        'halo', 'hai', 'hallo', 'pagi', 'siang', 'sore', 'malam', 'selamat', 'terima', 'kasih', 'makasih',
        'thanks', 'thank', 'you', 'oke', 'okay', 'baik', 'siap', 'the', 'and', 'how', 'what', 'why', 'can',
    ];

    /**
     * @param list<int> $productIds
     * @return list<array{article_id:int,title:string,content:string}>
     */
    public function search(string $query, array $productIds, int $k = 3): array
    {
        $productIds = array_values(array_map('intval', $productIds));
        $words = self::contentWords($query);
        if ($productIds === [] || $words === []) {
            return [];
        }

        // Kode (mis. reason code BI-FAST "U171"): artikel yang memuat kode itu langsung
        // relevan, walau pertanyaannya pendek ("U171 artinya apa?"); artikel lain tidak.
        // Dicari dengan kodenya saja supaya kata umum ("transaksi") tidak menggeser hasilnya.
        $codes = self::codes($query);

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
            [implode(' | ', $codes ?: $words), ...$productIds, max(1, $k) * 4]
        );

        // Full-text OR cukup satu kata cocok: buang artikel yang hanya kebetulan sama
        // satu-dua kata, supaya sumber yang tampil memang menjawab pertanyaannya.
        $need = max(min(2, count($words)), (int) ceil(count($words) * self::MIN_COVERAGE));
        $rows = array_filter($rows, function ($r) use ($words, $need, $codes) {
            $text = mb_strtolower($r->title . ' ' . self::plain((string) $r->body_html, PHP_INT_MAX));
            if ($codes !== []) {
                return count(array_filter($codes, fn ($c) => preg_match('/(?<![\p{L}\p{N}])' . preg_quote($c, '/') . '(?![\p{L}\p{N}])/u', $text))) > 0;
            }

            return count(array_filter($words, fn ($w) => str_contains($text, $w))) >= $need;
        });

        return array_map(fn ($r) => [
            'article_id' => (int) $r->id,
            'title' => (string) $r->title,
            'content' => self::plain((string) $r->body_html),
        ], array_slice(array_values($rows), 0, max(1, $k)));
    }

    /**
     * Contoh pertanyaan di Asisten: judul artikel KB terbit untuk produk organisasi.
     *
     * @param list<int> $productIds
     * @return list<string>
     */
    public function suggestions(array $productIds, int $limit = 3): array
    {
        if ($productIds === []) {
            return [];
        }

        return DB::table('kb_articles')
            ->where('status', 'published')
            ->whereIn('product_id', array_map('intval', $productIds))
            ->orderByDesc('published_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->pluck('title')
            ->map(fn ($t) => (string) $t)
            ->all();
    }

    private const SMALL_TALK = [
        'halo', 'hai', 'hallo', 'hello', 'pagi', 'siang', 'sore', 'malam', 'selamat', 'terima', 'kasih',
        'makasih', 'thanks', 'thank', 'you', 'oke', 'okay', 'baik', 'siap', 'sip', 'mantap', 'min', 'kak',
    ];

    /** Sapaan / basa-basi saja ("halo", "terima kasih", "oke"): tidak dicarikan sumber. */
    /**
     * Customer meminta daftar ("sebutkan semua…", "apa saja…"): tiga artikel teratas saja
     * membuat daftar yang tampak lengkap padahal tidak, jadi diambil sampai LIST_K.
     */
    public static function wantsList(string $text): bool
    {
        return (bool) preg_match('/\b(sebutkan|daftar|apa\s+(saja|aja)|list|all)\b|^\s*(semua|seluruh)\b/iu', $text);
    }

    public static function isSmallTalk(string $text): bool
    {
        $parts = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];

        return array_diff($parts, self::SMALL_TALK) === [];
    }

    /** Kode di pertanyaan (huruf diikuti ≥ 2 angka, mis. reason code "u171"), huruf kecil. */
    public static function codes(string $query): array
    {
        return array_values(array_filter(self::words($query), fn ($w) => preg_match('/^\p{L}\d{2,}$/u', $w)));
    }

    /** Kata penting pertanyaan (tanpa kata umum/sapaan); dipakai juga untuk "pertanyaan sungguhan". */
    public static function contentWords(string $query): array
    {
        return array_values(array_diff(self::words($query), self::STOPWORDS));
    }

    /** Kata huruf/angka ≥ 3 karakter, huruf kecil, unik, maksimal 12. */
    private static function words(string $query): array
    {
        $parts = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($query), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $parts = array_filter($parts, fn ($w) => mb_strlen($w) >= 3);

        return array_slice(array_values(array_unique($parts)), 0, self::MAX_WORDS);
    }

    private static function plain(string $html, int $chars = self::CONTENT_CHARS): string
    {
        $text = html_entity_decode(preg_replace('/<[^>]+>/', ' ', $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return mb_substr(trim(preg_replace('/\s+/u', ' ', $text)), 0, $chars);
    }
}
