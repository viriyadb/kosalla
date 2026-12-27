<?php

namespace App\Services\Ai;

/**
 * Pemotong teks dokumen AI (G4 §4.6): ±800 karakter dengan tumpang tindih 150, per halaman.
 *
 * Cara memotongnya sama dengan ROSA (RecursiveCharacterTextSplitter bahasa "markdown"):
 * dicoba dulu di batas yang paling bermakna — judul bagian, lalu paragraf, lalu baris
 * (baris tabel), lalu kata — dan baru memotong di tengah kata bila satu kata saja sudah
 * melebihi batas. Potongan yang bersebelahan tumpang tindih dalam satuan utuh (baris atau
 * kata), bukan sejumlah karakter. Akibatnya nilai sebuah tabel tidak terpisah di tengah
 * baris dan satu bagian tidak tercampur dengan bagian berikutnya.
 *
 * Teks disensor (Redactor) sebelum dipotong, jadi potongan yang di-embed & disimpan sudah aman.
 */
class TextChunker
{
    /** Urutan batas yang dicoba, dari yang paling bermakna. Sama dengan daftar yang dipakai ROSA. */
    private const SEPARATORS = [
        "\n## ", "\n### ", "\n#### ", "\n##### ", "\n###### ",
        "```\n\n",
        "\n\n***\n\n", "\n\n---\n\n", "\n\n___\n\n",
        "\n\n", "\n", ' ', '',
    ];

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
            // Garis pemisah tabel docling selebar kolomnya (ratusan tanda hubung): dipendekkan.
            $text = preg_replace_callback('/^\|[-:| ]+$/mu', fn ($m) => preg_replace('/-{3,}/', '---', $m[0]), $text);
            $text = trim(preg_replace("/\n{3,}/u", "\n\n", $text));
            if ($text === '') {
                continue;
            }

            foreach (self::split($text, self::SEPARATORS, $size, $overlap) as $content) {
                $chunks[] = ['page' => (int) $page['page'], 'index' => $index++, 'content' => $content];
            }
        }

        return $chunks;
    }

    /**
     * @param list<string> $separators
     * @return list<string>
     */
    private static function split(string $text, array $separators, int $size, int $overlap): array
    {
        // Batas pertama dalam daftar yang memang ada di teks; '' = potong per karakter.
        $separator = '';
        $rest = null;
        foreach ($separators as $i => $s) {
            if ($s === '') {
                break;
            }
            if (str_contains($text, $s)) {
                $separator = $s;
                $rest = array_slice($separators, $i + 1);
                break;
            }
        }

        // Pembatas ikut di awal bagian sesudahnya, jadi judul tetap menempel pada isinya.
        $pattern = $separator === '' ? '//u' : '/(?=' . preg_quote($separator, '/') . ')/u';
        $parts = preg_split($pattern, $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];

        $out = [];
        $small = [];
        foreach ($parts as $part) {
            if (mb_strlen($part) < $size) {
                $small[] = $part;

                continue;
            }
            if ($small !== []) {
                array_push($out, ...self::merge($small, $size, $overlap));
                $small = [];
            }
            if ($rest === null) {
                $out[] = $part;
            } else {
                array_push($out, ...self::split($part, $rest, $size, $overlap));
            }
        }
        if ($small !== []) {
            array_push($out, ...self::merge($small, $size, $overlap));
        }

        return $out;
    }

    /**
     * Gabungkan bagian-bagian kecil menjadi potongan sebesar mungkin tanpa melewati $size.
     * Potongan berikutnya dimulai dari bagian-bagian terakhir potongan sebelumnya selama
     * jumlahnya tidak lebih dari $overlap.
     *
     * @param list<string> $parts
     * @return list<string>
     */
    private static function merge(array $parts, int $size, int $overlap): array
    {
        $out = [];
        $current = [];
        $total = 0;

        foreach ($parts as $part) {
            $len = mb_strlen($part);
            if ($total + $len > $size && $current !== []) {
                self::push($out, $current);
                while ($total > $overlap || ($total + $len > $size && $total > 0)) {
                    $total -= mb_strlen(array_shift($current));
                }
            }
            $current[] = $part;
            $total += $len;
        }
        self::push($out, $current);

        return $out;
    }

    /** @param list<string> $out */
    private static function push(array &$out, array $parts): void
    {
        $text = trim(implode('', $parts));
        if ($text !== '') {
            $out[] = $text;
        }
    }
}
