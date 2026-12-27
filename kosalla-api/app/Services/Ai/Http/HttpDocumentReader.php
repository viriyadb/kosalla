<?php

namespace App\Services\Ai\Http;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\DocumentReader;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Pembaca dokumen docling-serve (v1). Markdown dipecah per halaman lewat
 * penanda `md_page_break_placeholder`; halaman kosong dilewati tapi nomornya tetap.
 */
class HttpDocumentReader implements DocumentReader
{
    public const PAGE_BREAK = '<!-- halaman -->';

    public function read(string $absolutePath, string $originalName): array
    {
        // Dialirkan dari disk: file 50 MB tidak dimuat utuh ke memori worker (batas 256 MB).
        // Tidak ditutup di sini: stream milik permintaan HTTP dan ditutup saat permintaan itu dibuang.
        $file = @fopen($absolutePath, 'r');
        if ($file === false) {
            throw new AiUnavailable('File dokumen tidak bisa dibuka.');
        }

        try {
            $res = Http::timeout((int) config('ai.docling_timeout', 900))
                ->acceptJson()
                ->attach('files', $file, $originalName)
                ->post(config('ai.docling_url') . '/v1/convert/file', [
                    'to_formats' => 'md',
                    'do_ocr' => 'true',
                    'md_page_break_placeholder' => self::PAGE_BREAK,
                ]);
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
