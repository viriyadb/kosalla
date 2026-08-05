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
}
