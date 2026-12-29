<?php

namespace Tests\Unit\Ai;

use App\Services\Ai\TextChunker;
use PHPUnit\Framework\TestCase;

/** G4 tahap 2 Task 3: potongan ±800 karakter, tumpang tindih 150, per halaman. */
class TextChunkerTest extends TestCase
{
    private function words(int $length, string $word = 'jaringan'): string
    {
        $out = '';
        $i = 0;
        while (mb_strlen($out) < $length) {
            $out .= $word . $i++ . ' ';
        }

        return trim($out);
    }

    public function test_short_page_is_one_chunk_with_page_number(): void
    {
        $chunks = TextChunker::chunk([['page' => 3, 'text' => 'Cara reset router: tekan tombol 10 detik.']]);

        $this->assertSame([['page' => 3, 'index' => 0, 'content' => 'Cara reset router: tekan tombol 10 detik.']], $chunks);
    }

    public function test_long_page_splits_with_overlap(): void
    {
        $chunks = TextChunker::chunk([['page' => 1, 'text' => $this->words(2000)]]);

        $this->assertGreaterThanOrEqual(3, count($chunks));
        foreach ($chunks as $i => $c) {
            $this->assertLessThanOrEqual(800, mb_strlen($c['content']));
            $this->assertSame($i, $c['index']);
        }
        for ($i = 0; $i < count($chunks) - 1; $i++) {
            $tail = mb_substr($chunks[$i]['content'], -170);
            $head = mb_substr($chunks[$i + 1]['content'], 0, 20);
            $this->assertStringContainsString($head, $tail, "potongan {$i} tidak tumpang tindih");
        }
    }

    public function test_chunks_never_cross_pages(): void
    {
        $chunks = TextChunker::chunk([
            ['page' => 1, 'text' => 'Halaman satu.'],
            ['page' => 2, 'text' => 'Halaman dua.'],
        ]);

        $this->assertSame([1, 2], array_column($chunks, 'page'));
        $this->assertSame([0, 1], array_column($chunks, 'index'));
        $this->assertSame('Halaman satu.', $chunks[0]['content']);
    }

    public function test_does_not_cut_inside_a_word(): void
    {
        $text = $this->words(1700, 'konfigurasi');
        $allWords = explode(' ', $text);

        foreach (TextChunker::chunk([['page' => 1, 'text' => $text]]) as $c) {
            foreach (explode(' ', $c['content']) as $w) {
                $this->assertContains($w, $allWords, "kata terpotong: {$w}");
            }
        }
    }

    public function test_multibyte_text_is_not_broken(): void
    {
        $text = str_repeat('Café résumé 🚀 naïve ', 120);

        $chunks = TextChunker::chunk([['page' => 1, 'text' => $text]]);

        $this->assertGreaterThan(1, count($chunks));
        foreach ($chunks as $c) {
            $this->assertTrue(mb_check_encoding($c['content'], 'UTF-8'));
        }
    }

    public function test_secrets_are_redacted_before_chunking(): void
    {
        $chunks = TextChunker::chunk([['page' => 1, 'text' => 'Akses panel: password=Rahasia#1 lalu login.']]);

        $this->assertStringContainsString('[DISAMARKAN]', $chunks[0]['content']);
        $this->assertStringNotContainsString('Rahasia#1', $chunks[0]['content']);
    }

    public function test_memotong_di_batas_judul_markdown_bukan_di_tengah_bagian(): void
    {
        $a = "## Syarat koneksi\n\n" . $this->words(420, 'syarat');
        $b = "## Langkah pemulihan\n\n" . $this->words(560, 'langkah');

        $chunks = TextChunker::chunk([['page' => 1, 'text' => $a . "\n\n" . $b]]);

        $this->assertCount(2, $chunks);
        $this->assertStringStartsWith('## Syarat koneksi', $chunks[0]['content']);
        $this->assertStringNotContainsString('langkah', $chunks[0]['content']);
        $this->assertStringStartsWith('## Langkah pemulihan', $chunks[1]['content']);
        $this->assertStringNotContainsString('syarat', $chunks[1]['content']);
    }

    public function test_memotong_di_batas_paragraf(): void
    {
        $paragraphs = [$this->words(350, 'satu'), $this->words(350, 'dua'), $this->words(350, 'tiga')];

        $chunks = TextChunker::chunk([['page' => 1, 'text' => implode("\n\n", $paragraphs)]]);

        $this->assertSame([$paragraphs[0] . "\n\n" . $paragraphs[1], $paragraphs[2]], array_column($chunks, 'content'));
    }

    public function test_baris_tabel_tidak_terbelah(): void
    {
        $rows = ['| Kode | Arti | Tindakan |', '| --- | --- | --- |'];
        for ($i = 1; $i <= 40; $i++) {
            $rows[] = "| U{$i}00 | Transaksi ditolak karena alasan nomor {$i} | Hubungi bank penerima lalu ulangi |";
        }

        $chunks = TextChunker::chunk([['page' => 7, 'text' => "Daftar kode penolakan.\n\n" . implode("\n", $rows)]]);

        $this->assertGreaterThan(2, count($chunks));
        foreach ($chunks as $c) {
            $this->assertLessThanOrEqual(800, mb_strlen($c['content']));
            foreach (explode("\n", $c['content']) as $line) {
                if (str_contains($line, '|')) {
                    $this->assertContains($line, $rows, "baris tabel terbelah: {$line}");
                }
            }
        }
        // Tidak ada baris yang hilang.
        $all = implode("\n", array_column($chunks, 'content'));
        foreach ($rows as $row) {
            $this->assertStringContainsString($row, $all);
        }
    }

    public function test_garis_pemisah_tabel_docling_dipendekkan(): void
    {
        // docling melebarkan garis pemisah selebar kolom; terukur 12-27% isi potongan dokumen
        // BI-FAST hanyalah tanda hubung, dan ada potongan yang berisi garis saja.
        $table = "| Reason Code | Comment |\n|" . str_repeat('-', 15) . '|' . str_repeat('-', 900) . "|\n| U110 | Saldo tidak cukup |";

        $chunks = TextChunker::chunk([['page' => 1, 'text' => "Teks -------- biasa tidak diubah.\n\n" . $table]]);

        $this->assertSame(
            ["Teks -------- biasa tidak diubah.\n\n| Reason Code | Comment |\n|---|---|\n| U110 | Saldo tidak cukup |"],
            array_column($chunks, 'content'),
        );
    }

    public function test_garis_pemisah_dengan_perataan_tetap_sah(): void
    {
        $chunks = TextChunker::chunk([['page' => 1, 'text' => "| A | B |\n| :------ | ------: |\n| 1 | 2 |"]]);

        $this->assertSame("| A | B |\n| :--- | ---: |\n| 1 | 2 |", $chunks[0]['content']);
    }

    public function test_kata_lebih_panjang_dari_batas_tetap_dipotong(): void
    {
        $chunks = TextChunker::chunk([['page' => 1, 'text' => str_repeat('a', 2000)]]);

        $this->assertGreaterThanOrEqual(3, count($chunks));
        foreach ($chunks as $c) {
            $this->assertLessThanOrEqual(800, mb_strlen($c['content']));
        }
    }

    public function test_blank_pages_are_skipped(): void
    {
        $chunks = TextChunker::chunk([
            ['page' => 1, 'text' => "   \n\n  "],
            ['page' => 2, 'text' => 'Isi.'],
        ]);

        $this->assertSame([['page' => 2, 'index' => 0, 'content' => 'Isi.']], $chunks);
    }
}
