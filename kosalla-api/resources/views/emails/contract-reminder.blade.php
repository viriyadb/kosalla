@use('App\Support\EmailFormat')
@php
    $ff = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
    // Pil sisa waktu: merah ≤7 hari / sudah habis, kuning ≤30 hari, abu sisanya.
    $pill = function (int $days) {
        [$bg, $fg] = $days <= 7 ? ['#fdecef', '#be123c'] : ($days <= 30 ? ['#fdf3dc', '#92580a'] : ['#eef1f2', '#5f6f75']);
        $text = $days < 0 ? 'sudah habis ' . abs($days) . ' hari' : "{$days} hari lagi";

        return [$bg, $fg, $text];
    };
@endphp
<x-email.layout
    :preheader="$preheader"
    ribbon="Pengingat kontrak"
    :title="$counts['total'] . ' kontrak perlu ditindaklanjuti'"
    :reason="$reason"
    :no-ticket="true">
    <x-slot:lead>Sudah habis: <b>{{ $counts['expired'] }}</b> · 30 hari lagi atau kurang: <b>{{ $counts['soon'] }}</b> · Masuk masa pengingat: <b>{{ $counts['reminder'] }}</b>. Segera hubungi customer untuk perpanjangan agar layanan support tidak terputus.</x-slot:lead>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="padding:0 0 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid #e3e8ea;border-radius:10px;">
        {{-- Bertumpuk, bukan tabel 5 kolom, supaya tidak terpotong di HP. --}}
        @foreach ($rows as $r)
            @php([$bg, $fg, $text] = $pill((int) $r['days_left']))
            <tr>
                <td style="padding:12px 14px;{!! $ff !!}{{ $loop->first ? '' : 'border-top:1px solid #e3e8ea;' }}">
                    <div style="font-size:14px;font-weight:600;color:#1f2a30;">{{ $r['organization']['name'] }}</div>
                    <div style="font-size:13px;line-height:1.6;color:#3d4b51;"><span style="font-family:Consolas,Menlo,monospace;font-size:12.5px;">{{ $r['contract_number'] }}</span> · berakhir {{ EmailFormat::date(\Illuminate\Support\Carbon::parse($r['end_date'])) }}</div>
                    <div style="font-size:13px;line-height:1.6;color:#5f6f75;">Tindak lanjut: {{ $r['followup_label'] ?? 'Belum ada' }}@if (! empty($r['followup_note'])) · {{ $r['followup_note'] }}@endif</div>
                </td>
                <td align="right" style="padding:12px 14px;vertical-align:top;{!! $ff !!}{{ $loop->first ? '' : 'border-top:1px solid #e3e8ea;' }}">
                    <span style="background:{{ $bg }};color:{{ $fg }};font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;white-space:nowrap;">{{ $text }}</span>
                </td>
            </tr>
        @endforeach
    </table>
    </td></tr></table>

    @if ($url)
        <x-email.button label="Buka halaman Kontrak" :url="$url" />
    @else
        <x-email.text>Tindak lanjut dicatat oleh Admin Viriya di halaman Kontrak.</x-email.text>
    @endif
</x-email.layout>
