{{--
  Artikel KB yang disisipkan di balasan (desain B, revisi F1).
  `articles` = [['title' => …, 'product' => ?string, 'url' => …], …]. Kosong → tidak dirender.
--}}
@props(['articles' => []])
@php($ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;")
@if(! empty($articles))
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid #99f6e4;border-radius:10px;background:#f0fdfa;">
  <tr><td style="padding:12px 14px 4px;{!! $ff !!}font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0f766e;">Artikel yang dilampirkan</td></tr>
  @foreach($articles as $a)
  <tr><td style="padding:8px 14px {{ $loop->last ? '12px' : '8px' }};{!! $ff !!}{{ $loop->last ? '' : 'border-bottom:1px solid #ccfbf1;' }}">
    <a href="{{ $a['url'] }}" target="_blank" style="font-size:14px;font-weight:600;color:#0f766e;">{{ $a['title'] }}</a>
    <div style="font-size:12px;color:#5f6f75;margin-top:2px;">Knowledge Base{{ ! empty($a['product']) ? ' · ' . $a['product'] : '' }}</div>
  </td></tr>
  @endforeach
</table>
</td></tr></table>
@endif
