<?php

namespace App\Services\Ai;

/**
 * Pemotong teks dokumen AI (G4 §4.6): ±800 karakter dengan tumpang tindih 150,
 * tidak melewati batas halaman dan tidak memotong di tengah kata. Teks disensor
 * (Redactor) sebelum dipotong, jadi potongan yang di-embed & disimpan sudah aman.
 */
class TextChunker
{
    /** Jendela pemotongan boleh mundur sejauh ini untuk mencari spasi. */
    private const WORD_BACKTRACK = 100;

    /**
     * @param list<array{page:int,text:string}> $pages
     * @return list<array{page:int,index:int,content:string}>
     */
    public static function chunk(array $pages, int $size = 800, int $overlap = 150): array
    {
        $chunks = [];
        $index = 0;

        foreach ($pages as $page) {
            $text = Redactor::redact((string) $page['text']);
            $text = preg_replace('/[ \t]+/u', ' ', $text);
            $text = trim(preg_replace("/\n{3,}/u", "\n\n", $text));
            if ($text === '') {
                continue;
            }

            foreach (self::split($text, $size, $overlap) as $content) {
                $chunks[] = ['page' => (int) $page['page'], 'index' => $index++, 'content' => $content];
            }
        }

        return $chunks;
    }

    /** @return list<string> */
    private static function split(string $text, int $size, int $overlap): array
    {
        $chars = preg_split('//u', $text, -1, PREG_SPLIT_NO_EMPTY);
        $len = count($chars);
        if ($len <= $size) {
            return [$text];
        }

        $isSpace = fn (int $i) => $chars[$i] === ' ' || $chars[$i] === "\n";
        $out = [];
        $start = 0;

        while ($start < $len) {
            $end = min($start + $size, $len);

            if ($end < $len) {
                for ($p = $end; $p > max($start, $end - self::WORD_BACKTRACK); $p--) {
                    if ($isSpace($p)) {
                        $end = $p;
                        break;
                    }
                }
            }

            $piece = trim(implode('', array_slice($chars, $start, $end - $start)));
            if ($piece !== '') {
                $out[] = $piece;
            }
            if ($end >= $len) {
                break;
            }

            // Mulai berikutnya: mundur $overlap, lalu maju ke awal kata.
            $next = max($start + 1, $end - $overlap);
            while ($next < $end && !$isSpace($next - 1)) {
                $next++;
            }
            $start = $next;
        }

        return $out;
    }
}
