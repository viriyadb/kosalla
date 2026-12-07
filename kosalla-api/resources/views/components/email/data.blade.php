{{--
  Data tiket dua kolom (desain B). `rows` = [label => nilai]. Nilai null/'' dibuang.
  Nilai berbentuk ['pill' => 'Open', 'tone' => 'open'|'other'] tampil sebagai pil,
  ['mono' => 'TCK-…'] tampil monospace. Semua nilai di-escape.
--}}
@props(['rows' => []])
@php
    $ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
    $cells = collect($rows)
        ->filter(function ($v) {
            if (is_array($v)) {
                $v = $v['pill'] ?? $v['mono'] ?? null;
            }
            return $v !== null && trim((string) $v) !== '';
        })
        ->map(fn ($v, $k) => ['label' => $k, 'value' => $v])
        ->values()
        ->chunk(2);
@endphp
@if($cells->isNotEmpty())
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:#f6f8f9;border-radius:10px;">
@foreach($cells as $pair)
  <tr>
  @foreach($pair as $cell)
    <td width="50%" style="padding:10px 12px;vertical-align:top;{!! $ff !!}">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#5f6f75;">{{ $cell['label'] }}</div>
      <div style="font-size:14px;color:#1f2a30;margin-top:2px;">@if(is_array($cell['value']) && isset($cell['value']['pill']))<span style="{{ ($cell['value']['tone'] ?? 'other') === 'open' ? 'background:#e0f2fe;color:#0369a1' : 'background:#eef1f2;color:#5f6f75' }};font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;white-space:nowrap;">{{ $cell['value']['pill'] }}</span>@elseif(is_array($cell['value']))<span style="font-family:Consolas,Menlo,monospace;">{{ $cell['value']['mono'] }}</span>@else{{ $cell['value'] }}@endif</div>
    </td>
  @endforeach
  @if($pair->count() < 2)<td width="50%"></td>@endif
  </tr>
@endforeach
</table>
</td></tr></table>
@endif
