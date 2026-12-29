{{--
  Kerangka email desain B "Kop warna" (fitur Tampilan email baru).
  Tabel + gaya inline saja (aman Gmail/Outlook): tanpa <style>, tanpa gambar.
  Slot: $lead (kalimat pembuka, boleh <b>), $slot (kotak pesan, data, tombol, teks).
  `noTicket` = email akun (lupa/ganti password): kaki tidak menyebut balasan ke tiket.
--}}
@props([
    'preheader' => '',
    'ticketNumber' => null,
    'ribbon' => '',
    'internal' => false,
    'title' => '',
    'reason' => '',
    'noTicket' => false,
])
@php($ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;")
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>{{ $title }}</title>
</head>
<body style="margin:0;padding:0;background:#e8eef0;">
<span style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#e8eef0;mso-hide:all;">{{ $preheader }}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#e8eef0;">
<tr><td align="center" style="padding:24px 12px;">
{{-- Outlook desktop mengabaikan max-width: kunci lebar 600px lewat tabel bersyarat. --}}
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;border-collapse:separate;background:#ffffff;border-radius:14px;word-break:break-word;overflow-wrap:anywhere;">
  <tr><td style="background:#0f766e;border-radius:14px 14px 0 0;padding:18px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
      <td style="{!! $ff !!}font-size:18px;font-weight:800;letter-spacing:0.1em;color:#ffffff;">KOSALLA</td>
      <td align="right" style="font-family:Consolas,Menlo,monospace;font-size:12px;color:#99f6e4;">{{ $ticketNumber ?: 'Ticketing & KMS' }}</td>
    </tr></table>
  </td></tr>
@if($internal)
  <tr><td style="background:#fffbeb;padding:10px 28px;{!! $ff !!}font-size:13px;color:#92400e;"><b>Catatan internal</b> · hanya untuk staf Viriya. Customer tidak menerima email ini.</td></tr>
@else
  <tr><td style="background:#ccfbf1;padding:10px 28px;{!! $ff !!}font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0f766e;">{{ $ribbon }}</td></tr>
@endif
  <tr><td style="padding:24px 28px 20px;">
    <div style="{!! $ff !!}font-size:22px;line-height:1.3;font-weight:700;color:#1f2a30;margin-top:6px;">{{ $title }}</div>
    <div style="{!! $ff !!}font-size:14px;line-height:1.55;color:#3d4b51;margin-top:8px;">{{ $lead ?? '' }}</div>
  </td></tr>
  <tr><td style="padding:0 28px;">{{ $slot }}</td></tr>
  <tr><td style="background:#f6f8f9;border-top:1px solid #e3e8ea;border-radius:0 0 14px 14px;padding:16px 28px;{!! $ff !!}font-size:12px;line-height:1.6;color:#5f6f75;">{{ $reason }}<br>{{ $noTicket ? 'Email otomatis dari Kosalla, jangan dibalas.' : 'Email otomatis dari Kosalla. Membalas email ini tidak masuk ke tiket, jadi balas lewat Kosalla.' }}<br><b style="color:#3d4b51;">Viriya</b> · Ticketing &amp; KMS</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
