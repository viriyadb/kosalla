{{-- Tombol selebar kartu + alamat cadangan (desain B). --}}
@props(['label' => 'Buka tiket', 'url' => ''])
@php($ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;")
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;"><tr><td align="center" style="background:#0f766e;border-radius:8px;"><a href="{{ $url }}" target="_blank" style="{!! $ff !!}display:block;padding:13px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">{{ $label }}</a></td></tr></table>
<div style="{!! $ff !!}font-size:12px;color:#5f6f75;margin-top:10px;">Tombol tidak bisa diklik? Buka <a href="{{ $url }}" target="_blank" style="color:#0d9488;word-break:break-all;">{{ $url }}</a></div>
</td></tr></table>
