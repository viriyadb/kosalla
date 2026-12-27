<?php

namespace App\Services\Ai;

/**
 * Apakah teks hasil baca dokumen benar-benar berisi kata, atau hanya tampak seperti teks.
 *
 * PDF bisa membawa lapisan teks yang rusak (font subset dengan peta karakter yang salah):
 * di layar terlihat benar, tetapi terbaca sebagai `%( 2 %(%3. /(((1&/&`. Tanpa cek ini
 * simbol itu ikut dipotong, di-embed, lalu sampai ke AI seolah isi dokumen.
 *
 * Aturannya sama dengan ROSA: dihitung per kata (dipisah spasi), bukan per karakter. Kata =
 * mengandung huruf; angka dan penanda Markdown tidak dihitung ke pihak mana pun, jadi tabel
 * angka bukan sampah; sisanya sampah. Terbaca bila sedikitnya separuh yang dinilai adalah kata.
 */
class Legibility
{
    private const WORD_SHARE = 0.5;

    private const LETTER = '/[\p{L}\p{M}]/u';
    private const NUMBER = '/^[(]?[+-]?\p{N}[\p{N}.,:;%\/()+-]*$/u';
    private const STRUCTURE = '/^[|#*_>`=~-]+$/u';
    // docling meng-escape Markdown; tanpa ini "amp" pada "&amp;" terhitung sebagai kata.
    private const ENTITY = '/&(?:[a-z]+|#\d+|#x[\da-f]+);/i';

    /** @return array{words:int, junk:int} */
    public static function measure(string $text): array
    {
        $words = 0;
        $junk = 0;
        foreach (preg_split('/\s+/u', preg_replace(self::ENTITY, '&', $text)) ?: [] as $token) {
            if ($token === '' || preg_match(self::STRUCTURE, $token) || preg_match(self::NUMBER, $token)) {
                continue;
            }
            preg_match(self::LETTER, $token) ? $words++ : $junk++;
        }

        return ['words' => $words, 'junk' => $junk];
    }

    /** Terlalu sedikit untuk dinilai = terbaca: satu coretan nyasar bukan bukti font rusak. */
    public static function isLegible(string $text, int $minTokens = 1): bool
    {
        ['words' => $words, 'junk' => $junk] = self::measure($text);
        $judged = $words + $junk;

        return $judged < $minTokens || $words / $judged >= self::WORD_SHARE;
    }
}
