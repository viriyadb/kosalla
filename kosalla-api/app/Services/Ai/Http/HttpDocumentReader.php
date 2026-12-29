<?php

namespace App\Services\Ai\Http;

use App\Models\AiDocument;
use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\DocumentReader;
use App\Services\Ai\DocumentTooLong;
use App\Services\Ai\Legibility;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Pembaca dokumen docling-serve (v1): kirim sebagai tugas latar, tanya status berkala,
 * lalu ambil hasil (cara yang sama dengan ROSA). Markdown dipecah per halaman lewat
 * penanda `md_page_break_placeholder`; halaman kosong dilewati tapi nomornya tetap.
 *
 * Bila ada halaman yang terbaca sebagai simbol (lihat Legibility), dokumen dibaca ulang
 * dengan OCR paksa dan hasilnya dipakai untuk halaman-halaman itu saja. OCR biasa (`do_ocr`)
 * mempertahankan lapisan teks yang rusak; hanya `force_ocr` yang menggantinya. Beda dengan
 * ROSA, yang memakai hasil OCR paksa untuk seluruh dokumen.
 */
class HttpDocumentReader implements DocumentReader
{
    public const PAGE_BREAK = '<!-- halaman -->';

    /** Halaman dengan kata lebih sedikit dari ini terlalu pendek untuk dinilai rusak. */
    private const MIN_PAGE_TOKENS = 5;

    /** Detik. Mengunggah file sampai 50 MB; membaca dokumennya sendiri berjalan di latar. */
    private const SUBMIT_TIMEOUT = 300;
    /** Detik di atas lama long-poll untuk satu kali tanya status. */
    private const POLL_TIMEOUT = 30;
    /** Detik. Hasil ratusan halaman bisa beberapa MB. */
    private const RESULT_TIMEOUT = 120;

    public function read(string $absolutePath, string $originalName): array
    {
        $pages = $this->convert($absolutePath, $originalName, false);

        $broken = array_filter($pages, fn ($p) => !Legibility::isLegible($p['text'], self::MIN_PAGE_TOKENS));
        if ($broken === []) {
            return $pages;
        }

        Log::info('Halaman dokumen AI tidak terbaca, dibaca ulang dengan OCR paksa', [
            'file' => $originalName, 'pages' => array_column($broken, 'page'),
        ]);
        $forced = array_column($this->convert($absolutePath, $originalName, true), 'text', 'page');

        // Hanya halaman yang rusak yang diganti. Terukur pada dokumen BI-FAST: OCR paksa mengubah
        // ±8% kata di halaman yang lapisan teksnya sudah benar (RelatedEndToEndId -> RelatedEndToEndld),
        // jadi halaman yang bagus tetap memakai teks aslinya. Halaman yang tetap tidak terbaca dibuang:
        // simbol tanpa arti tidak boleh ikut dipotong dan di-embed.
        $out = [];
        foreach ($pages as $i => $page) {
            if (!isset($broken[$i])) {
                $out[] = $page;

                continue;
            }
            $text = $forced[$page['page']] ?? '';
            if ($text !== '' && Legibility::isLegible($text, self::MIN_PAGE_TOKENS)) {
                $out[] = ['page' => $page['page'], 'text' => $text];
            }
        }

        return $out;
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
            // Gambar jadi penanda, bukan base64 (yang akan ikut dipotong dan di-embed seolah teks).
            // Bawaan docling 1.25 sudah begitu; dikirim eksplisit supaya tidak bergantung pada bawaan.
            'image_export_mode' => 'placeholder',
        ];
        if ($forceOcr) {
            $options['force_ocr'] = 'true';
        }
        // Satu halaman di atas batas: cukup untuk tahu dokumennya terlalu panjang tanpa membaca
        // sisanya (terukur ±1,4-1,6 detik per halaman di GPU yang dipakai bersama).
        $options[] = ['name' => 'page_range', 'contents' => '1'];
        $options[] = ['name' => 'page_range', 'contents' => (string) (AiDocument::MAX_PAGES + 1)];

        $taskId = $this->submit($file, $originalName, $options);
        $this->waitUntilDone($taskId);

        try {
            $res = $this->http(self::RESULT_TIMEOUT)->get($this->url("/v1/result/{$taskId}"));
        } catch (Throwable $e) {
            throw new AiUnavailable('Pembaca dokumen tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
        }

        $md = $res->successful() ? $res->json('document.md_content') : null;
        if (!is_string($md)) {
            throw new AiUnavailable('Pembaca dokumen gagal (HTTP ' . $res->status() . ').');
        }

        $parts = explode(self::PAGE_BREAK, $md);
        if (count($parts) > AiDocument::MAX_PAGES) {
            throw new DocumentTooLong();
        }

        $pages = [];
        foreach ($parts as $i => $chunk) {
            $text = trim($chunk);
            if ($text !== '') {
                $pages[] = ['page' => $i + 1, 'text' => $text];
            }
        }

        return $pages;
    }

    /**
     * Kirim dokumen sebagai tugas latar. Endpoint sinkron `/v1/convert/file` diputus docling
     * setelah DOCLING_SERVE_MAX_SYNC_WAIT (120 detik, HTTP 504) — terukur ±1,4 detik per
     * halaman, jadi dokumen di atas ±80 halaman tidak pernah selesai lewat endpoint itu.
     *
     * @param resource $file
     */
    private function submit($file, string $originalName, array $options): string
    {
        try {
            $res = $this->http(self::SUBMIT_TIMEOUT)
                ->attach('files', $file, $originalName)
                ->post($this->url('/v1/convert/file/async'), $options);
        } catch (Throwable $e) {
            throw new AiUnavailable('Pembaca dokumen tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
        }

        $taskId = $res->successful() ? $res->json('task_id') : null;
        if (!is_string($taskId) || $taskId === '') {
            throw new AiUnavailable('Pembaca dokumen menolak dokumen (HTTP ' . $res->status() . ').');
        }

        return $taskId;
    }

    /** Tanya status berkala sampai selesai, gagal, atau melewati `ai.docling_timeout`. */
    private function waitUntilDone(string $taskId): void
    {
        $deadline = microtime(true) + (int) config('ai.docling_timeout', 900);
        $poll = max(0, (int) config('ai.docling_poll_seconds', 5));

        while (true) {
            $asked = microtime(true);
            try {
                // `wait` = docling menahan jawaban sampai selesai atau $poll detik (long-poll).
                $res = $this->http($poll + self::POLL_TIMEOUT)
                    ->get($this->url("/v1/status/poll/{$taskId}"), $poll > 0 ? ['wait' => $poll] : []);
            } catch (Throwable $e) {
                throw new AiUnavailable('Pembaca dokumen tidak bisa dihubungi: ' . $e->getMessage(), 0, $e);
            }
            if (!$res->successful()) {
                throw new AiUnavailable('Status pembaca dokumen gagal dibaca (HTTP ' . $res->status() . ').');
            }

            $status = (string) $res->json('task_status');
            // partial_success tetap dipakai: dokumen yang satu halamannya gagal masih berguna.
            if ($status === 'success' || $status === 'partial_success') {
                return;
            }
            if ($status === 'failure') {
                throw new AiUnavailable('Pembaca dokumen gagal membaca dokumen.');
            }
            if (microtime(true) >= $deadline) {
                throw new AiUnavailable("Pembaca dokumen tidak selesai dalam batas waktu (status terakhir: {$status}).");
            }

            $wait = $poll - (microtime(true) - $asked);
            if ($wait > 0) {
                usleep((int) ($wait * 1_000_000));
            }
        }
    }

    private function http(int $timeout): PendingRequest
    {
        // docling-serve menolak (401) tanpa kuncinya sendiri; kunci server AI tidak berlaku di sana.
        $key = (string) config('ai.docling_api_key');

        return Http::timeout($timeout)->acceptJson()->withHeaders($key === '' ? [] : ['X-Api-Key' => $key]);
    }

    private function url(string $path): string
    {
        return config('ai.docling_url') . $path;
    }
}
