@php
    $ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
    $boxes = [
        ['Tiket baru', $counts['new'], '#f6f8f9', '#1f2a30', '#5f6f75'],
        ['Selesai', $counts['closed'], '#f6f8f9', '#047857', '#5f6f75'],
        ['Masih terbuka', $counts['open'], '#f6f8f9', '#1f2a30', '#5f6f75'],
        ['Lewat target', $counts['late'], '#fdecef', '#be123c', '#9f1239'],
    ];
    $tones = [
        'late'  => ['#fdecef', '#be123c'],
        'queue' => ['#fdf3dc', '#92580a'],
        'away'  => ['#eef1f2', '#5f6f75'],
    ];
@endphp
<x-email.layout
    :preheader="$preheader"
    ribbon="Ringkasan harian"
    :title="$title"
    reason="Anda menerima email ini karena Anda CEO di Kosalla. Tidak dikirim di hari libur."
    :no-ticket="true">
    <x-slot:lead>Gambaran satu hari dari semua organisasi. Email per tiket tetap Anda terima seperti biasa.</x-slot:lead>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:4px 0;"><tr>
    @foreach ($boxes as [$label, $n, $bg, $fg, $sub])
        <td width="25%" style="background:{{ $bg }};border-radius:10px;padding:10px 7px;vertical-align:top;word-break:normal;overflow-wrap:normal;{!! $ff !!}">
            <div style="font-size:22px;font-weight:700;color:{{ $fg }};">{{ $n }}</div>
            <div style="font-size:12px;color:{{ $sub }};">{{ $label }}</div>
        </td>
    @endforeach
    </tr></table>
    </td></tr></table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 6px;{!! $ff !!}font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#5f6f75;">Perlu perhatian</td></tr></table>
    @if (empty($attention))
        <x-email.text>Tidak ada tiket yang perlu perhatian.</x-email.text>
    @else
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid #e3e8ea;border-radius:10px;">
        @foreach ($attention as $row)
            @php([$bg, $fg] = $tones[$row['tone']] ?? $tones['away'])
            <tr>
                <td style="padding:10px 12px;{!! $ff !!}{{ $loop->first ? '' : 'border-top:1px solid #e3e8ea;' }}">
                    <div style="font-size:14px;font-weight:600;color:#1f2a30;">{{ $row['subject'] }}</div>
                    <div style="font-size:12px;color:#5f6f75;"><span style="font-family:Consolas,Menlo,monospace;">{{ $row['ticket_number'] }}</span> · {{ $row['line'] }}</div>
                </td>
                <td align="right" style="padding:10px 12px;{{ $loop->first ? '' : 'border-top:1px solid #e3e8ea;' }}{!! $ff !!}">
                    <span style="background:{{ $bg }};color:{{ $fg }};font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;white-space:nowrap;">{{ $row['tag'] }}</span>
                </td>
            </tr>
        @endforeach
        </table>
        </td></tr></table>
    @endif

    <x-email.button label="Buka Dashboard" :url="$url" />
</x-email.layout>
