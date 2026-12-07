<?php

namespace App\Support;

use DOMDocument;
use DOMElement;
use DOMNode;
use DOMXPath;

/**
 * Sanitizer HTML berbasis DOM (tanpa dependency tambahan).
 *
 * Dipakai untuk membersihkan body_html Knowledge Base sebelum dirender ke PDF
 * oleh DomPDF, dan isi pesan tiket sebelum masuk ke email. Strategi: whitelist
 * tag + attribute. Tag berbahaya dibuang beserta isinya, tag tak dikenal
 * di-"unwrap" (isi/teks dipertahankan).
 *
 * Catatan keamanan:
 * - Semua attribute event handler (on*) otomatis hilang (tidak ada di whitelist).
 * - href hanya boleh http/https/mailto/anchor/relative (javascript: & data: ditolak,
 *   juga bila disamarkan dengan spasi/karakter kontrol seperti "java\tscript:").
 * - img hanya boleh data:image base64 (tertanam) -> tidak ada fetch jaringan,
 *   konsisten dengan DomPDF isRemoteEnabled = false.
 * - Tag penutup liar (mis. </td></tr></table>) tidak bisa keluar dari isi:
 *   hasil selalu seimbang dan isi setelah tag liar tetap dipertahankan.
 *
 * cleanForEmail(): sama dengan clean(), tetapi mempertahankan gaya dari editor
 * yang aman saja (warna teks & perataan), dibangun ulang dari nilai tervalidasi.
 */
class HtmlSanitizer
{
    /** Tag yang boleh tetap ada di output. */
    private const ALLOWED_TAGS = [
        'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'ul', 'ol', 'li',
        'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
        'blockquote', 'code', 'pre', 'a', 'img', 'span', 'div', 'hr',
    ];

    /** Tag yang dibuang total beserta seluruh isinya. */
    private const DANGEROUS_TAGS = [
        'script', 'style', 'iframe', 'object', 'embed', 'form', 'input',
        'button', 'select', 'option', 'textarea', 'link', 'meta', 'base',
        'frame', 'frameset', 'applet', 'audio', 'video', 'source', 'track',
        'svg', 'math', 'noscript',
    ];

    /** Attribute yang diizinkan per tag (selain ini dibuang). */
    private const ALLOWED_ATTRS = [
        'a'   => ['href', 'title'],
        'img' => ['src', 'alt', 'width', 'height'],
        'td'  => ['colspan', 'rowspan'],
        'th'  => ['colspan', 'rowspan'],
    ];

    /** Tag yang boleh membawa style aman (hanya di cleanForEmail). */
    private const STYLE_TAGS = [
        'p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'blockquote',
    ];

    private const ROOT_ID = '__kb_root__';

    public static function clean(?string $html): string
    {
        return self::sanitize($html, false);
    }

    /** Untuk isi pesan di email: seperti clean(), plus warna teks & perataan yang aman. */
    public static function cleanForEmail(?string $html): string
    {
        return self::sanitize($html, true);
    }

    private static function sanitize(?string $html, bool $keepSafeStyles): string
    {
        $html = (string) $html;
        if (trim($html) === '') {
            return '';
        }

        $dom = new DOMDocument('1.0', 'UTF-8');
        $previous = libxml_use_internal_errors(true);

        // Bungkus dengan root tunggal + paksa UTF-8. LIBXML_NONET cegah akses jaringan.
        $wrapped = '<?xml encoding="UTF-8"?><div id="' . self::ROOT_ID . '">' . $html . '</div>';
        $dom->loadHTML($wrapped, LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_NONET);

        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $root = (new DOMXPath($dom))->query('//*[@id="' . self::ROOT_ID . '"]')->item(0);
        if (!($root instanceof DOMElement)) {
            return '';
        }
        self::unwrap($root);

        // Tag penutup liar (mis. </div>, </body></html>) bisa menutup pembungkus
        // lebih awal: sisa isi jadi saudara pembungkus di <body>, bahkan di <html>
        // kedua. Kumpulkan semua isi itu (kecuali <head>) ke satu wadah baru.
        $container = $dom->createElement('div');
        foreach (iterator_to_array($dom->childNodes) as $top) {
            if (!($top instanceof DOMElement)) {
                continue; // doctype / processing instruction
            }
            foreach (iterator_to_array($top->childNodes) as $node) {
                $name = strtolower($node->nodeName);
                if ($name === 'head') {
                    continue;
                }
                $children = $name === 'body' ? iterator_to_array($node->childNodes) : [$node];
                foreach ($children as $child) {
                    $container->appendChild($child);
                }
            }
        }

        self::sanitizeChildren($container, $keepSafeStyles);

        $out = '';
        foreach (iterator_to_array($container->childNodes) as $child) {
            $out .= $dom->saveHTML($child);
        }

        return trim($out);
    }

    private static function sanitizeChildren(DOMNode $node, bool $keepSafeStyles): void
    {
        // Salin ke array dulu: koleksi bisa berubah saat node dimodifikasi.
        foreach (iterator_to_array($node->childNodes) as $child) {
            self::sanitizeNode($child, $keepSafeStyles);
        }
    }

    private static function sanitizeNode(DOMNode $node, bool $keepSafeStyles): void
    {
        // Buang komentar HTML.
        if ($node->nodeType === XML_COMMENT_NODE) {
            $node->parentNode?->removeChild($node);
            return;
        }

        // Text node aman, biarkan.
        if (!($node instanceof DOMElement)) {
            return;
        }

        $tag = strtolower($node->nodeName);

        // Tag berbahaya -> buang beserta isinya.
        if (in_array($tag, self::DANGEROUS_TAGS, true)) {
            $node->parentNode?->removeChild($node);
            return;
        }

        // Bersihkan anak lebih dulu (rekursif).
        self::sanitizeChildren($node, $keepSafeStyles);

        // Tag tak dikenal -> unwrap (pertahankan isi/teks).
        if (!in_array($tag, self::ALLOWED_TAGS, true)) {
            self::unwrap($node);
            return;
        }

        self::cleanAttributes($node, $tag, $keepSafeStyles);
    }

    private static function cleanAttributes(DOMElement $el, string $tag, bool $keepSafeStyles): void
    {
        $allowed = self::ALLOWED_ATTRS[$tag] ?? [];

        foreach (iterator_to_array($el->attributes) as $attr) {
            $name = strtolower($attr->nodeName);

            if ($name === 'style' && $keepSafeStyles && in_array($tag, self::STYLE_TAGS, true)) {
                $style = self::safeStyle((string) $attr->nodeValue);
                $el->removeAttribute($attr->nodeName);
                if ($style !== '') {
                    $el->setAttribute('style', $style);
                }
                continue;
            }

            // Bukan whitelist (termasuk semua on*, style, class) -> buang.
            if (!in_array($name, $allowed, true)) {
                $el->removeAttribute($attr->nodeName);
                continue;
            }

            $value = trim($attr->nodeValue ?? '');

            if ($name === 'href' && !self::isSafeHref($value)) {
                $el->removeAttribute($attr->nodeName);
            }

            if ($name === 'src' && !self::isSafeImgSrc($value)) {
                // src remote/berbahaya -> buang elemen img agar tidak fetch jaringan.
                $el->parentNode?->removeChild($el);
                return;
            }
        }
    }

    /**
     * Bangun ulang style hanya dari deklarasi yang lolos validasi ketat:
     * color (hex / rgb[a] angka / nama warna) dan text-align. Selain itu dibuang,
     * jadi url(), expression(), komentar, escape CSS, position, dsb. tak pernah lolos.
     */
    private static function safeStyle(string $style): string
    {
        $kept = [];
        foreach (explode(';', $style) as $decl) {
            if (!str_contains($decl, ':')) {
                continue;
            }
            [$prop, $value] = array_map('trim', explode(':', $decl, 2));
            $prop = strtolower($prop);

            if ($prop === 'color' && preg_match(
                '/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i',
                $value
            )) {
                $kept['color'] = $value;
            } elseif ($prop === 'text-align' && in_array(strtolower($value), ['left', 'right', 'center', 'justify'], true)) {
                $kept['text-align'] = strtolower($value);
            }
        }

        $out = [];
        foreach ($kept as $prop => $value) {
            $out[] = $prop . ':' . $value;
        }

        return implode(';', $out);
    }

    private static function isSafeHref(string $url): bool
    {
        // Browser membuang spasi/karakter kontrol di URL (mis. "java\tscript:"),
        // jadi periksa skema setelah semuanya dibuang.
        $url = (string) preg_replace('/[\x00-\x20\x7F]+/', '', $url);
        if ($url === '') {
            return false;
        }
        // Anchor & path relatif aman.
        if (str_starts_with($url, '#') || str_starts_with($url, '/')) {
            return true;
        }
        if (!preg_match('/^([a-z][a-z0-9+.\-]*):/i', $url, $m)) {
            return true; // relative (mis. "halaman.html")
        }
        return in_array(strtolower($m[1]), ['http', 'https', 'mailto'], true);
    }

    private static function isSafeImgSrc(string $url): bool
    {
        if ($url === '') {
            return false;
        }
        // Hanya izinkan data URI gambar (tertanam). Cegah fetch jaringan.
        return (bool) preg_match('#^data:image/[a-z0-9.+\-]+;base64,#i', $url);
    }

    private static function unwrap(DOMElement $el): void
    {
        $parent = $el->parentNode;
        if (!$parent) {
            return;
        }
        while ($el->firstChild) {
            $parent->insertBefore($el->firstChild, $el);
        }
        $parent->removeChild($el);
    }
}
