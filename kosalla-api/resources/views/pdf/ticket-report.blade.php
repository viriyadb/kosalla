{{--
  PDF report daftar tiket (fitur 6). Variabel dari TicketPdfService::reportViewData():
  $meta [[label, nilai]], $summary [[label, nilai]], $rows [number, subject, status,
  priority, created, closed, duration, creator]. Tanpa isi pesan, tanpa SLA.
--}}
@extends('pdf.ticket-layout')

@section('styles')
    .sum { width: 100%; border-collapse: collapse; margin: 0 0 12px 0; }
    .sum td { border: 1px solid #e2e8f0; padding: 5px 8px; width: 25%; }
    .sum-k { font-size: 8.5px; color: #64748b; }
    .sum-v { font-size: 13px; font-weight: bold; color: #0f172a; }
    .list { width: 100%; border-collapse: collapse; }
    .list thead { display: table-header-group; }
    .list tr { page-break-inside: avoid; }
    .list th {
        background: #f1f5f9;
        color: #334155;
        font-size: 8.5px;
        text-align: left;
        padding: 4px 4px;
        border-bottom: 1px solid #cbd5e1;
    }
    .list td { font-size: 8.5px; padding: 3px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .nw { white-space: nowrap; }
    .empty { text-align: center; color: #94a3b8; padding: 10px 4px; }
@endsection

@section('content')
    <table class="meta">
        @foreach($meta as $row)
            <tr>
                <th>{{ $row[0] }}</th>
                <td>{{ $row[1] }}</td>
            </tr>
        @endforeach
    </table>

    <table class="sum">
        <tr>
            @foreach($summary as $item)
                <td>
                    <div class="sum-k">{{ $item[0] }}</div>
                    <div class="sum-v">{{ $item[1] }}</div>
                </td>
            @endforeach
        </tr>
    </table>

    <table class="list">
        <thead>
            <tr>
                <th>No. tiket</th>
                <th>Subjek</th>
                <th>Status</th>
                <th>Prioritas</th>
                <th>Dibuat</th>
                <th>Ditutup</th>
                <th>Durasi</th>
                <th>Pembuat</th>
            </tr>
        </thead>
        <tbody>
            @forelse($rows as $r)
                <tr>
                    <td class="nw">{{ $r['number'] }}</td>
                    <td>{{ $r['subject'] }}</td>
                    <td class="nw">{{ $r['status'] }}</td>
                    <td>{{ $r['priority'] }}</td>
                    <td class="nw">{{ $r['created'] }}</td>
                    <td class="nw">{{ $r['closed'] }}</td>
                    <td class="nw">{{ $r['duration'] }}</td>
                    <td>{{ $r['creator'] }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="8" class="empty">Tidak ada tiket dengan filter ini.</td>
                </tr>
            @endforelse
        </tbody>
    </table>
@endsection
