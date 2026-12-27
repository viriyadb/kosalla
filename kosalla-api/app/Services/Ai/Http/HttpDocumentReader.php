<?php

namespace App\Services\Ai\Http;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\Legibility;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Pembaca dokumen docling-serve (v1). Markdown dipecah per halaman lewat
 * penanda `md_page_break_placeholder`; halaman kosong dilewati tapi nomornya tetap.
 *
 * Bila ada halaman yang lapisan teksnya terbaca sebagai simbol (lihat Legibility),
 * seluruh dokumen dibaca ulang dengan OCR paksa — cara yang sama dengan ROSA. OCR biasa
 * (`do_ocr`) mempertahankan lapisan teks yang rusak; hanya `force_ocr` yang menggantinya.
 */
class HttpDocumentReader implements DocumentReader
{
    public const PAGE_BREAK = '<!-- halaman -->';

    /** Halaman dengan kata lebih sedikit dari ini terlalu pendek untuk dinilai rusak. */
    private const MIN_PAGE_TOKENS = 5;

    public function read(string $absolutePath, string $originalName): array
    {
        $pages = $this->convert($absolutePath, $originalName, false);

        foreach ($pages as $page) {
            if (!Legibility::isLegible($page['text'], self::MIN_PAGE_TOKENS)) {
                Log::info('Lapisan teks dokumen AI rusak, dibaca ulang dengan OCR paksa', ['file' => $originalName, 'page' => $page['page']]);

                return $this->convert($absolutePath, $originalName, true);
            }
        }

        return $pages;
    }

    /** @return list<array{page:int,text:string}> */
    private function convert(string $absolutePath, string $originalName, bool $forceOcr): array
    {
        // Dialirkan dari disk: file 50 MB tidak dimuat utuh ke memori worker (batas 256 MB).
        // Tidak ditutup di sini: stream milik permintaan HTTP dan ditutup saat permintaan itu dibuang.
        $file = @fopen($absolutePath, 'r');
        if ($file === false) {
            throw new AiUnavailable('File dokumen tidak bisa dibuka.');
        }

        $options = [
            'to_formats' => 'md',
            'do_ocr' => 'true',
            'md_page_break_placeholder' => self::PAGE_BREAK,
            // Gambar jadi penanda, bukan base64: gambar base64 akan ikut dipotong dan di-embed seolah teks.
            'image_export_mode' => 'placeholder',
        ];
        if ($forceOcr) {
            $options['force_ocr'] = 'true';
        }

        // docling-serve menolak (401) tanpa kuncinya sendiri; kunci server AI tidak berlaku di sana.
        $key = (string) config('ai.docling_api_key');

        try {
            $res = Http::timeout((int) config('ai.docling_timeout', 900))
                ->acceptJson()
                ->withHeaders($key === '' ? [] : ['X-Api-Key' => $key])
                ->attach('files', $file, $originalName)
                ->post(config('ai.docling_url') . '/v1/convert/file', $options);
        } catch (Throwable $e) {
            throw new AiUnavailable('Pembaca dokumen tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
        }

        $md = $res->successful() ? $res->json('document.md_content') : null;
        if (!is_string($md)) {
            throw new AiUnavailable('Pembaca dokumen gagal (HTTP ' . $res->status() . ').');
        }

        $pages = [];
        foreach (explode(self::PAGE_BREAK, $md) as $i => $chunk) {
            $text = trim($chunk);
            if ($text !== '') {
                $pages[] = ['page' => $i + 1, 'text' => $text];
            }
        }

        return $pages;
    }
}
