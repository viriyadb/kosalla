{{--
  Layout bersama PDF tiket (fitur 6) — DomPDF, A4 portrait.
  Kepala & kaki position:fixed → muncul di setiap halaman.
  CSS sederhana (tanpa flex/grid) agar stabil di DomPDF. Tanpa SLA.
  Variabel: $docTitle, $docSubtitle, $internal, $printedBy, $printedAt.
--}}
<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>{{ $docTitle }} {{ $docSubtitle }}</title>
<style>
    @page { margin: 100px 36px 62px 36px; }
    * { box-sizing: border-box; }
    body {
        font-family: DejaVu Sans, sans-serif;
        font-size: 10px;
        color: #1e293b;
        line-height: 1.45;
        background: #ffffff;
        margin: 0;
    }

    header { position: fixed; top: -84px; left: 0; right: 0; height: 74px; }
    .head { width: 100%; border-collapse: collapse; }
    .head td { padding: 0; vertical-align: top; }
    .brand-name { font-size: 15px; font-weight: bold; color: #0f172a; letter-spacing: 1px; }
    .brand-sub { font-size: 9px; color: #64748b; }
    .head-right { text-align: right; }
    .doc-title { font-size: 14px; font-weight: bold; color: #0f172a; }
    .doc-sub { font-size: 9.5px; color: #475569; }
    .mark {
        display: inline-block;
        margin-top: 3px;
        padding: 2px 6px;
        border: 1px solid #b91c1c;
        color: #b91c1c;
        font-size: 8.5px;
        font-weight: bold;
        letter-spacing: 0.5px;
    }
    .head-rule { border: 0; border-top: 2px solid #0f172a; margin: 6px 0 0 0; }

    footer {
        position: fixed;
        bottom: -44px;
        left: 0; right: 0;
        height: 28px;
        font-size: 8.5px;
        color: #64748b;
        border-top: 1px solid #e2e8f0;
        padding-top: 5px;
    }
    .foot { width: 100%; border-collapse: collapse; }
    .foot td { padding: 0; }
    .foot-right { text-align: right; white-space: nowrap; }
    .pagenum:after { content: counter(page); }
    .pagecount:after { content: counter(pages); }

    .meta { width: 100%; border-collapse: collapse; margin: 0 0 12px 0; }
    .meta th, .meta td { border: 1px solid #e2e8f0; padding: 4px 7px; text-align: left; vertical-align: top; }
    .meta th { width: 130px; background: #f8fafc; color: #475569; font-weight: bold; }

    .sec {
        font-size: 10.5px;
        font-weight: bold;
        color: #0f172a;
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 3px;
        margin: 14px 0 7px 0;
    }
    .muted { color: #94a3b8; }

    @yield('styles')
</style>
</head>
<body>
    <header>
        <table class="head">
            <tr>
                <td>
                    <div class="brand-name">KOSALLA</div>
                    <div class="brand-sub">Viriya · Ticketing &amp; KMS</div>
                </td>
                <td class="head-right">
                    <div class="doc-title">{{ $docTitle }}</div>
                    <div class="doc-sub">{{ $docSubtitle }}</div>
                    @if($internal)
                        <div class="mark">INTERNAL · JANGAN DIKIRIM KE CUSTOMER</div>
                    @endif
                </td>
            </tr>
        </table>
        <hr class="head-rule">
    </header>

    <footer>
        <table class="foot">
            <tr>
                <td>Dicetak oleh {{ $printedBy }} · {{ $printedAt }}{{ $internal ? ' · INTERNAL' : '' }}</td>
                <td class="foot-right">Halaman <span class="pagenum"></span> dari <span class="pagecount"></span></td>
            </tr>
        </table>
    </footer>

    <main>
        @yield('content')
    </main>
</body>
</html>
