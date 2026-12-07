<?php

namespace Tests\Feature\Notification;

use Illuminate\Support\Str;

/**
 * Isi pesan (HTML dari editor) ikut masuk ke email. Sanitizer saat simpan masih
 * berbasis regex, jadi email wajib membersihkan ulang saat render. Trait ini
 * menyediakan isi pesan jahat + pemeriksaan bahwa semuanya sudah dinetralkan.
 */
trait SanitizedEmailBodyAssertions
{
    private function maliciousBody(): string
    {
        return '<p>Halo <span style="color: #e11d48; font-family: Inter">penting</span></p>'
            . '<svg/onload=alert(1)><circle r="1"/></svg>'
            . '<a href=javascript:alert(2)>tautan satu</a>'
            . '<a href="&#106;avascript:alert(3)">tautan dua</a>'
            . '<a href="java&#x09;script:alert(4)">tautan tiga</a>'
            . '<form action="https://evil.test/login"><input name="pw"></form>'
            . '<meta http-equiv="refresh" content="0;url=https://evil.test/">'
            . '<base href="https://evil.test/">'
            . '<link rel="stylesheet" href="https://evil.test/x.css">'
            . '<img src="https://evil.test/track.png">'
            . '</div></td></tr></table></td></tr></table>'
            . '<table><tr><td><a href="https://evil.test/phish" style="display:block;background:#0f766e;color:#ffffff">Masuk ulang ke Kosalla</a>'
            . '<p>Akhir pesan</p>';
    }

    /** @param string $nextMarker teks bagian asli email yang harus tetap muncul SETELAH pesan */
    private function assertMaliciousBodyNeutralised(string $html, string $nextMarker): void
    {
        // <head> layout memang punya <meta>; periksa mulai dari <body>.
        $body = Str::after($html, '<body');

        foreach (['<svg', 'onload', 'javascript:', 'avascript', 'alert(', '<form', '<input', '<meta', '<base', '<link',
            'evil.test/login', 'evil.test/x.css', 'evil.test/track.png', 'url=https://evil.test'] as $bad) {
            $this->assertStringNotContainsString($bad, $body, $bad);
        }
        $this->assertDoesNotMatchRegularExpression('/<img[^>]+src=["\']?(https?:)?\/\//i', $body);

        // Tombol palsu tidak boleh membawa gaya tombol asli.
        $this->assertStringNotContainsString('display:block;background:#0f766e;color:#ffffff">Masuk ulang', $body);

        // Warna teks dari editor tetap ada (aman), font-family dibuang.
        $this->assertStringContainsString('<span style="color:#e11d48">penting</span>', $body);
        $this->assertStringNotContainsString('font-family: Inter', $body);

        // Kerangka layout utuh: tag pembuka/penutup seimbang.
        foreach (['table', 'tr', 'td', 'div'] as $tag) {
            $this->assertSame(
                preg_match_all('/<' . $tag . '\b/i', $body),
                substr_count(strtolower($body), '</' . $tag . '>'),
                "<{$tag}> tidak seimbang"
            );
        }

        // Urutan tetap: akhir pesan -> bagian asli berikutnya -> kaki email.
        $end = strpos($body, 'Akhir pesan');
        $next = strpos($body, $nextMarker);
        $footer = strpos($body, 'Email otomatis dari Kosalla');
        $this->assertNotFalse($end, 'isi pesan setelah tag liar ikut hilang');
        $this->assertNotFalse($next);
        $this->assertNotFalse($footer);
        $this->assertLessThan($next, $end);
        $this->assertLessThan($footer, $next);
    }
}
