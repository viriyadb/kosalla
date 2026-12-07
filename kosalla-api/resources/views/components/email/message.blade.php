{{--
  Kotak pesan dengan inisial (desain B). `internal` = versi kuning catatan internal.
  `name` = judul kotak, `initialsOf` = nama untuk inisial (default `name`).
  Slot = isi pesan: HTML lewat HtmlSanitizer::cleanForEmail() saat render, atau teks ter-escape.
--}}
@props(['name' => '', 'meta' => '', 'initialsOf' => null, 'internal' => false])
@php
    $ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
    $initials = \App\Support\EmailFormat::initials($initialsOf ?? $name);
@endphp
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid {{ $internal ? '#f2c94c' : '#e3e8ea' }};border-radius:10px;background:{{ $internal ? '#fffbeb' : '#ffffff' }};"><tr>
  <td width="44" style="padding:14px 0 14px 14px;vertical-align:top;"><div style="width:32px;height:32px;line-height:32px;border-radius:16px;text-align:center;background:{{ $internal ? '#f2c94c' : '#0d9488' }};color:{{ $internal ? '#92400e' : '#ffffff' }};{!! $ff !!}font-size:12px;font-weight:700;">{{ $initials }}</div></td>
  <td style="padding:14px 14px 14px 10px;vertical-align:top;">
    <div style="{!! $ff !!}font-size:13px;color:#1f2a30;font-weight:600;">{{ $name }}</div>
    @if($meta !== '' && $meta !== null)<div style="{!! $ff !!}font-size:12px;color:#5f6f75;">{{ $meta }}</div>@endif
    <div style="{!! $ff !!}font-size:14px;line-height:1.55;color:#1f2a30;margin-top:8px;word-break:break-word;">{{ $slot }}</div>
  </td>
</tr></table>
</td></tr></table>
