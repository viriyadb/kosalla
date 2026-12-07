<?php

namespace Tests\Unit\Support;

use App\Support\HtmlSanitizer;
use Tests\TestCase;

class HtmlSanitizerTest extends TestCase
{
    public function test_empty_and_whitespace_returns_empty_string(): void
    {
        $this->assertSame('', HtmlSanitizer::clean(null));
        $this->assertSame('', HtmlSanitizer::clean('   '));
    }

    public function test_allowed_tags_are_preserved(): void
    {
        $out = HtmlSanitizer::clean('<p>Hello <strong>world</strong></p>');
        $this->assertStringContainsString('<p>', $out);
        $this->assertStringContainsString('<strong>world</strong>', $out);
    }

    public function test_dangerous_tags_are_removed_with_content(): void
    {
        $out = HtmlSanitizer::clean('<p>ok</p><script>alert(1)</script><style>.x{}</style>');
        $this->assertStringNotContainsString('script', $out);
        $this->assertStringNotContainsString('alert', $out);
        $this->assertStringNotContainsString('style', $out);
        $this->assertStringContainsString('ok', $out);
    }

    public function test_unknown_tags_are_unwrapped_keeping_text(): void
    {
        $out = HtmlSanitizer::clean('<font size="5">keep this</font>');
        $this->assertStringNotContainsString('<font', $out);
        $this->assertStringContainsString('keep this', $out);
    }

    public function test_event_handlers_and_style_class_are_stripped(): void
    {
        $out = HtmlSanitizer::clean('<p onclick="evil()" style="color:red" class="c">x</p>');
        $this->assertStringNotContainsString('onclick', $out);
        $this->assertStringNotContainsString('style', $out);
        $this->assertStringNotContainsString('class', $out);
    }

    public function test_unsafe_href_is_removed_but_safe_kept(): void
    {
        $js = HtmlSanitizer::clean('<a href="javascript:alert(1)">x</a>');
        $this->assertStringNotContainsString('javascript', $js);

        $http = HtmlSanitizer::clean('<a href="https://example.com" title="t">x</a>');
        $this->assertStringContainsString('https://example.com', $http);

        $this->assertStringContainsString('#sec', HtmlSanitizer::clean('<a href="#sec">x</a>'));
        $this->assertStringContainsString('mailto:a@b.com', HtmlSanitizer::clean('<a href="mailto:a@b.com">x</a>'));
        $this->assertStringContainsString('/rel', HtmlSanitizer::clean('<a href="/rel">x</a>'));
        $this->assertStringContainsString('page.html', HtmlSanitizer::clean('<a href="page.html">x</a>'));
    }

    public function test_remote_img_removed_but_data_uri_kept(): void
    {
        $remote = HtmlSanitizer::clean('<p><img src="https://evil.com/x.png"></p>');
        $this->assertStringNotContainsString('evil.com', $remote);

        $data = HtmlSanitizer::clean('<img src="data:image/png;base64,AAAA" alt="a" width="10" height="10">');
        $this->assertStringContainsString('data:image/png;base64,AAAA', $data);
    }

    public function test_html_comments_are_removed(): void
    {
        $out = HtmlSanitizer::clean('<p>a<!-- secret -->b</p>');
        $this->assertStringNotContainsString('secret', $out);
    }

    public function test_table_cell_span_attributes_are_allowed(): void
    {
        $out = HtmlSanitizer::clean('<table><tr><td colspan="2" rowspan="3">c</td></tr></table>');
        $this->assertStringContainsString('colspan="2"', $out);
        $this->assertStringContainsString('rowspan="3"', $out);
    }

    public function test_obfuscated_javascript_href_is_removed(): void
    {
        foreach ([
            '<a href=javascript:alert(1)>x</a>',
            '<a href="&#106;avascript:alert(1)">x</a>',
            '<a href="java&#x09;script:alert(1)">x</a>',
            "<a href=\"java\nscript:alert(1)\">x</a>",
            '<a href="&#x01;javascript:alert(1)">x</a>',
            '<a href=" JaVaScRiPt:alert(1)">x</a>',
        ] as $html) {
            $out = HtmlSanitizer::clean($html);
            $this->assertStringNotContainsString('href', $out, $html);
            $this->assertStringContainsString('x', $out);
        }
    }

    public function test_stray_closing_tags_do_not_drop_or_unbalance_content(): void
    {
        $out = HtmlSanitizer::clean('<p>a</p></div></td></tr></table><p>b</p></body></html><p>c</p>');

        $this->assertStringContainsString('<p>a</p>', $out);
        $this->assertStringContainsString('<p>b</p>', $out);
        $this->assertStringContainsString('<p>c</p>', $out);
        $this->assertStringNotContainsString('</div>', $out);
        $this->assertStringNotContainsString('</table>', $out);
    }

    public function test_default_clean_still_strips_all_styles(): void
    {
        $out = HtmlSanitizer::clean('<span style="color:#e11d48">x</span>');
        $this->assertStringNotContainsString('style', $out);
    }

    public function test_clean_for_email_keeps_only_safe_colour_and_alignment(): void
    {
        $out = HtmlSanitizer::cleanForEmail(
            '<p style="text-align: center">t</p>'
            . '<span style="color: rgb(225, 29, 72); font-family: Inter">r</span>'
            . '<span style="color: #958DF1">h</span>'
            . '<h2 style="text-align:right;COLOR:teal">j</h2>'
        );

        $this->assertStringContainsString('<p style="text-align:center">t</p>', $out);
        $this->assertStringContainsString('<span style="color:rgb(225, 29, 72)">r</span>', $out);
        $this->assertStringContainsString('<span style="color:#958DF1">h</span>', $out);
        $this->assertStringContainsString('<h2 style="text-align:right;color:teal">j</h2>', $out);
        $this->assertStringNotContainsString('font-family', $out);
    }

    public function test_clean_for_email_drops_unsafe_style_values(): void
    {
        $out = HtmlSanitizer::cleanForEmail(
            '<span style="color: expression(alert(1))">a</span>'
            . '<span style="color: red; background-image: url(https://evil.test/x.png)">b</span>'
            . '<span style="color:#fff;position:fixed;top:0">c</span>'
            . '<span style="color: red /* x */; text-align: \6a ustify">d</span>'
            . '<p style="text-align: center; background: url(https://evil.test/y)">e</p>'
            . '<a href="https://example.com" style="display:block;background:#0f766e;color:#fff">f</a>'
            . '<div style="color:red">g</div>'
        );

        foreach (['expression', 'url(', 'evil.test', 'position', 'top:', 'background', 'display', '/*', '\\'] as $bad) {
            $this->assertStringNotContainsString($bad, $out, $bad);
        }
        $this->assertStringContainsString('<span>a</span>', $out);
        $this->assertStringContainsString('<span style="color:red">b</span>', $out);
        $this->assertStringContainsString('<span style="color:#fff">c</span>', $out);
        $this->assertStringContainsString('<span>d</span>', $out);
        $this->assertStringContainsString('<p style="text-align:center">e</p>', $out);
        $this->assertStringContainsString('<a href="https://example.com">f</a>', $out);
        $this->assertStringContainsString('<div>g</div>', $out);
    }

    public function test_clean_for_email_drops_remote_images_and_dangerous_tags(): void
    {
        $out = HtmlSanitizer::cleanForEmail('<p>ok</p><img src="https://evil.test/t.png"><svg/onload=alert(1)></svg><form><input></form><meta http-equiv="refresh"><base href="https://evil.test/"><link rel="stylesheet" href="https://evil.test/x.css">');

        $this->assertSame('<p>ok</p>', $out);
    }
}
