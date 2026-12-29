{{--
  PDF satu tiket (fitur 6). Variabel dari TicketPdfService::ticketViewData():
  $rows [[label, nilai]], $descriptionHtml (sudah dibersihkan), $ticketAttachments,
  $messages [author, at, isInternal, bodyHtml (sudah dibersihkan), attachments].
--}}
@extends('pdf.ticket-layout')

@section('styles')
    .body { font-size: 10px; color: #1e293b; }
    .body p { margin: 3px 0; }
    .body ul, .body ol { margin: 3px 0; padding-left: 18px; }
    .body table { width: 100%; border-collapse: collapse; margin: 4px 0; }
    .body th, .body td { border: 1px solid #cbd5e1; padding: 3px 5px; }
    .body pre, .body code { font-family: DejaVu Sans Mono, monospace; font-size: 9px; }
    .body pre { white-space: pre-wrap; word-wrap: break-word; background: #f8fafc; padding: 5px; }
    .body a { color: #0f766e; }
    .att { font-size: 9px; color: #475569; margin-top: 2px; }
    .att-box { margin-top: 6px; }
    .msg { border: 1px solid #e2e8f0; padding: 6px 8px; margin: 0 0 6px 0; page-break-inside: avoid; }
    .msg.note { border-color: #f59e0b; background: #fffbeb; }
    .msg-h { width: 100%; border-collapse: collapse; margin-bottom: 3px; }
    .msg-h td { padding: 0; font-size: 9.5px; }
    .msg-at { text-align: right; color: #64748b; white-space: nowrap; }
    .tag { font-size: 8.5px; font-weight: bold; color: #b45309; }
@endsection

@section('content')
    <table class="meta">
        @foreach($rows as $row)
            <tr>
                <th>{{ $row[0] }}</th>
                <td>{{ $row[1] }}</td>
            </tr>
        @endforeach
    </table>

    <div class="sec">Deskripsi</div>
    <div class="body">
        @if(trim($descriptionHtml) !== '')
            {!! $descriptionHtml !!}
        @else
            <p class="muted">Tidak ada deskripsi.</p>
        @endif
    </div>
    @if(count($ticketAttachments) > 0)
        <div class="att-box">
            <b>Lampiran tiket</b>
            @foreach($ticketAttachments as $a)
                <div class="att">{{ $a['name'] }} ({{ $a['size'] }})</div>
            @endforeach
        </div>
    @endif

    <div class="sec">Percakapan · {{ count($messages) }} pesan{{ $internal ? ', termasuk catatan internal' : '' }}</div>
    @forelse($messages as $m)
        <div class="msg{{ $m['isInternal'] ? ' note' : '' }}">
            <table class="msg-h">
                <tr>
                    <td><b>{{ $m['author'] }}</b>@if($m['isInternal']) &nbsp;<span class="tag">Catatan internal</span>@endif</td>
                    <td class="msg-at">{{ $m['at'] }}</td>
                </tr>
            </table>
            <div class="body">{!! $m['bodyHtml'] !!}</div>
            @foreach($m['attachments'] as $a)
                <div class="att">Lampiran: {{ $a['name'] }} ({{ $a['size'] }})</div>
            @endforeach
        </div>
    @empty
        <p class="muted">Belum ada pesan.</p>
    @endforelse
@endsection
