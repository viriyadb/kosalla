<?php

namespace App\Services\Kb;

use App\Models\Ticket;
use App\Models\TicketComment;
use App\Services\OwnedMasterProductService;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Sisipkan artikel KB di balasan (fitur 21 fase 2). Hanya artikel terbit dari
 * produk yang dimiliki organisasi tiket, aturan yang sama dengan pembaca KB.
 */
class KbInsertService
{
    public const MAX_PER_REPLY = 3;
    private const SUGGEST_LIMIT = 5;
    private const SEARCH_LIMIT = 10;

    /** Kata umum yang tidak dipakai untuk saran dari subject. */
    private const STOPWORDS = [
        'yang', 'dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'tidak', 'tak', 'ada', 'ini', 'itu',
        'setelah', 'sejak', 'saat', 'sudah', 'belum', 'bisa', 'masih', 'juga', 'karena', 'agar', 'mohon', 'tolong',
        'saya', 'kami', 'kita', 'akan', 'lagi', 'sama', 'jadi', 'the', 'and', 'for', 'with', 'not', 'from', 'after',
    ];

    public function __construct(private OwnedMasterProductService $owned) {}

    /**
     * Tanpa $q: saran dari subject tiket. Dengan $q: cari judul.
     *
     * @return array<int, array{id:int,title:string,slug:string,product_name:?string,uses:int}>
     */
    public function candidates(Ticket $ticket, string $q = ''): array
    {
        $q = trim($q);
        $base = $this->ownedPublished($ticket);
        if ($base === null) {
            return [];
        }

        if ($q !== '') {
            $rows = $base->where('k.title', 'ilike', '%' . $this->escapeLike($q) . '%')
                ->orderByDesc('k.published_at')
                ->limit(self::SEARCH_LIMIT)
                ->get()
                ->all();

            return $this->present($rows);
        }

        $words = $this->keywords((string) $ticket->subject);
        if (empty($words)) {
            return [];
        }

        $rows = $base->where(function ($w) use ($words) {
            foreach ($words as $word) {
                $w->orWhere('k.title', 'ilike', '%' . $this->escapeLike($word) . '%');
            }
        })->get()->all();

        $score = fn ($r) => count(array_filter($words, fn ($w) => str_contains(mb_strtolower($r->title), $w)));

        return array_slice($this->present($rows, $score), 0, self::SUGGEST_LIMIT);
    }

    /**
     * Id artikel yang sah untuk tiket ini (terbit + produk milik org), unik, urut masukan.
     *
     * @param  array<int,mixed>  $ids
     * @return array<int,int>
     */
    public function validIds(Ticket $ticket, array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), fn ($id) => $id > 0)));
        $base = $this->ownedPublished($ticket);
        if (empty($ids) || $base === null) {
            return [];
        }
        $ok = $base->whereIn('k.id', $ids)->pluck('k.id')->map(fn ($id) => (int) $id)->all();

        return array_values(array_filter($ids, fn ($id) => in_array($id, $ok, true)));
    }

    /** @param  array<int,int>  $articleIds  sudah lolos validIds() */
    public function attach(Ticket $ticket, TicketComment $comment, array $articleIds): void
    {
        foreach ($articleIds as $id) {
            DB::table('ticket_comment_articles')->insert([
                'ticket_id'         => $ticket->id,
                'ticket_comment_id' => $comment->id,
                'kb_article_id'     => $id,
                'created_at'        => now(),
                'updated_at'        => now(),
            ]);
        }
    }

    /** @return array<int,string> */
    public function keywords(string $subject): array
    {
        $parts = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($subject)) ?: [];

        return array_values(array_unique(array_filter(
            $parts,
            fn ($w) => mb_strlen($w) >= 3 && !in_array($w, self::STOPWORDS, true)
        )));
    }

    private function ownedPublished(Ticket $ticket): ?Builder
    {
        $productIds = $this->owned->ownedMasterProductIds((int) $ticket->organization_id);
        if (empty($productIds)) {
            return null;
        }

        return DB::table('kb_articles as k')
            ->leftJoin('master_products as mp', 'mp.id', '=', 'k.product_id')
            ->where('k.status', 'published')
            ->whereNotNull('k.published_at')
            ->whereIn('k.product_id', $productIds)
            ->select(['k.id', 'k.title', 'k.slug', 'k.published_at', DB::raw('mp.name as product_name')]);
    }

    /** Tambah jumlah pemakaian, urut: skor kata cocok, paling sering dipakai, terbaru. */
    private function present(array $rows, ?callable $score = null): array
    {
        $ids = array_map(fn ($r) => (int) $r->id, $rows);
        $uses = empty($ids) ? [] : DB::table('ticket_comment_articles')
            ->whereIn('kb_article_id', $ids)
            ->groupBy('kb_article_id')
            ->selectRaw('kb_article_id, COUNT(DISTINCT ticket_id) as n')
            ->pluck('n', 'kb_article_id')
            ->map(fn ($n) => (int) $n)
            ->all();

        $out = array_map(fn ($r) => [
            'id'           => (int) $r->id,
            'title'        => $r->title,
            'slug'         => $r->slug,
            'product_name' => $r->product_name,
            'uses'         => $uses[(int) $r->id] ?? 0,
            '_score'       => $score ? $score($r) : 0,
            '_published'   => (string) $r->published_at,
        ], $rows);

        usort($out, fn ($a, $b) => [$b['_score'], $b['uses'], $b['_published']] <=> [$a['_score'], $a['uses'], $a['_published']]);

        return array_map(fn ($r) => array_diff_key($r, ['_score' => 1, '_published' => 1]), $out);
    }

    private function escapeLike(string $s): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $s);
    }
}
