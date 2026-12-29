<?php

namespace App\Services\Ai;

use Illuminate\Support\Facades\DB;

/**
 * Apakah pertanyaan customer jelas tentang produk yang BUKAN milik organisasinya?
 * Hanya dua sinyal: (a) kode yang ada di judul artikel KB terbit produk lain, atau (b) nama
 * produk lain disebut tanpa menyebut produk sendiri. Kemiripan isi dengan artikel produk
 * lain BUKAN sinyal: "backup gagal karena disk penuh" bisa terjadi di produk apa pun.
 *
 * Dipanggil untuk tiap pertanyaan sungguhan; sumber yang ditemukan di produk sendiri ikut
 * diberikan supaya pertanyaan yang memang terjawab di sana tidak ditolak.
 */
class OtherProductSignal
{
    /** Kata nama produk yang lebih pendek dari ini tidak berdiri sendiri ("bi", "sql"). */
    private const MIN_CHARS = 4;

    /** Kata umum di nama produk atau lingkungan kerja: tidak menunjuk satu produk tertentu. */
    private const GENERIC = [
        // jenis perangkat lunak
        'database', 'basis', 'data', 'middleware', 'server', 'client', 'sistem', 'system', 'aplikasi', 'application',
        'app', 'apps', 'service', 'services', 'layanan', 'platform', 'software', 'hardware', 'perangkat', 'lunak',
        'keras', 'network', 'jaringan', 'cloud', 'web', 'website', 'portal', 'mobile', 'online', 'digital', 'engine',
        'suite', 'tool', 'tools', 'module', 'modul', 'interface', 'cluster', 'storage', 'dashboard', 'solution', 'solusi',
        'produk', 'product', 'project', 'proyek', 'linux', 'windows', 'unix',
        // fungsi
        'connect', 'connector', 'connection', 'koneksi', 'gateway', 'integration', 'integrasi', 'management', 'manajemen',
        'manager', 'monitor', 'monitoring', 'security', 'keamanan', 'backup', 'restore', 'recovery', 'replication',
        'replikasi', 'report', 'reporting', 'laporan', 'support', 'maintenance', 'email', 'file', 'user', 'admin',
        'payment', 'pembayaran', 'transaction', 'transaksi', 'transfer', 'bank', 'banking', 'core', 'license', 'lisensi',
        // edisi dan sifat
        'enterprise', 'standard', 'standar', 'professional', 'express', 'advanced', 'basic', 'edition', 'edisi',
        'version', 'versi', 'internal', 'production', 'produksi', 'development', 'testing', 'high', 'availability',
        'fast', 'smart',
        // kata sambung
        'dan', 'untuk', 'dengan', 'dari', 'and', 'for', 'with', 'from', 'the',
    ];

    /**
     * @param list<int> $ownProductIds produk milik organisasi penanya
     * @param string $ownContext teks sumber yang ditemukan di produk milik organisasi ('' = tidak ada)
     */
    public function detect(string $question, array $ownProductIds, string $ownContext = ''): bool
    {
        $others = DB::table('master_products')->whereNotIn('id', $ownProductIds)->get(['id', 'name', 'is_active']);
        if ($others->isEmpty()) {
            return false;
        }

        $own = self::nameWords($this->names($ownProductIds));
        $asked = self::questionWords($question);
        if (array_intersect($asked, $own) !== []) {
            // Menyebut produknya sendiri ("Oracle saya error U258", "migrasi dari BI-FAST ke
            // Oracle"): tidak jelas tentang produk lain, jadi tidak ditolak.
            return false;
        }

        // (b) Nama produk lain disebut. Diperiksa walau produk sendiri punya artikel yang
        // mirip ("backup BI-FAST gagal" cocok dengan artikel backup Oracle), kecuali artikel
        // produk sendiri itu memang membahas produk tersebut ("Migrasi data dari Oracle").
        $foreign = array_diff(self::nameWords($others->where('is_active', true)->pluck('name')->all()), $own);
        $named = array_intersect($asked, $foreign);
        if ($named !== [] && array_intersect($named, self::questionWords($ownContext)) === []) {
            return true;
        }

        // (a) Kode milik produk lain, hanya bila produk sendiri tidak punya sumbernya.
        return $ownContext === '' && $this->codeBelongsTo(AiKbSearch::codes($question), $others->pluck('id')->all());
    }

    /**
     * Kode dianggap milik sebuah produk bila tertulis di JUDUL artikel terbitnya
     * ("Reason code U258 - …"). Isi artikel tidak dipakai: istilah seperti "v19" atau "x86"
     * berbentuk seperti kode dan bisa muncul di artikel produk mana pun.
     *
     * @param list<string> $codes
     * @param list<int> $productIds
     */
    private function codeBelongsTo(array $codes, array $productIds): bool
    {
        if ($codes === [] || $productIds === []) {
            return false;
        }

        return DB::table('kb_articles')
            ->where('status', 'published')
            ->whereIn('product_id', $productIds)
            ->where(function ($q) use ($codes) {
                foreach ($codes as $code) {
                    $q->orWhereRaw('title ~* ?', ['\\y' . preg_quote($code, '/') . '\\y']);
                }
            })
            ->exists();
    }

    /**
     * @param list<int> $productIds
     * @return list<string>
     */
    public function names(array $productIds): array
    {
        return DB::table('master_products')->whereIn('id', $productIds)->orderBy('name')->pluck('name')
            ->map(fn ($n) => (string) $n)->all();
    }

    /**
     * Nama produk Viriya aktif yang bukan milik organisasi (untuk penyaring).
     *
     * @param list<int> $ownProductIds
     * @return list<string>
     */
    public function otherNames(array $ownProductIds, int $limit = AssistantPrompts::GUARD_PRODUCTS): array
    {
        return DB::table('master_products')->whereNotIn('id', $ownProductIds)->where('is_active', true)
            ->orderBy('name')->limit($limit)->pluck('name')->map(fn ($n) => (string) $n)->all();
    }

    /**
     * Kata pembeda nama produk: "BI-FAST Middleware (Iris Connect)" → bifast, iris.
     *
     * @param list<string> $names
     * @return list<string>
     */
    public static function nameWords(array $names): array
    {
        $words = [];
        foreach ($names as $name) {
            $parts = self::split($name);
            foreach ($parts as $i => $part) {
                $words[] = $part;
                // Kata pendek hanya berarti bila digabung tetangganya: "bi" + "fast", "sql" + "server".
                $next = $parts[$i + 1] ?? null;
                if ($next !== null && (self::isShort($part) || self::isShort($next))) {
                    $words[] = $part . $next;
                }
            }
        }

        return array_values(array_unique(array_filter($words, fn ($w) => mb_strlen($w) >= self::MIN_CHARS
            && preg_match('/^\p{L}/u', $w) && !in_array($w, self::GENERIC, true))));
    }

    /** Kata utuh pertanyaan + gabungan dua kata bersebelahan, supaya "BI-FAST" / "Bi Fast" = "bifast". */
    private static function questionWords(string $question): array
    {
        $parts = self::split($question);
        $pairs = array_map(fn ($a, $b) => $a . $b, array_slice($parts, 0, -1), array_slice($parts, 1));

        return array_values(array_unique([...$parts, ...$pairs]));
    }

    private static function isShort(string $word): bool
    {
        return mb_strlen($word) < self::MIN_CHARS && preg_match('/^\p{L}/u', $word) && !in_array($word, self::GENERIC, true);
    }

    /** @return list<string> */
    private static function split(string $text): array
    {
        return preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
    }
}
