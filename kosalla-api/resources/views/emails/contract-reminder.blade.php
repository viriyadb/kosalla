<!doctype html>
<html>
  <body>
    <h2>{{ $subjectLine }}</h2>

    <p>
      Sudah habis: <strong>{{ $counts['expired'] }}</strong> ·
      30 hari lagi atau kurang: <strong>{{ $counts['soon'] }}</strong> ·
      Masuk masa pengingat: <strong>{{ $counts['reminder'] }}</strong>
    </p>

    <table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#e2e8f0;font-size:14px;">
      <tr style="background:#f8fafc;">
        <th align="left">Organisasi</th>
        <th align="left">No. kontrak</th>
        <th align="left">Berakhir</th>
        <th align="left">Tindak lanjut</th>
      </tr>
      @foreach ($rows as $r)
        <tr>
          <td>{{ $r['organization']['name'] }}</td>
          <td>{{ $r['contract_number'] }}</td>
          <td>
            {{ $r['end_date'] }}
            @if ($r['days_left'] < 0)
              (sudah habis {{ abs($r['days_left']) }} hari)
            @else
              ({{ $r['days_left'] }} hari lagi)
            @endif
          </td>
          <td>{{ $r['followup_label'] ?? 'Belum ada' }}@if ($r['followup_note']) — {{ $r['followup_note'] }}@endif</td>
        </tr>
      @endforeach
    </table>

    @if ($url)
      <p><a href="{{ $url }}">Buka halaman Contracts</a></p>
    @else
      <p>Tindak lanjut dicatat oleh Admin Viriya di halaman Contracts.</p>
    @endif
    <p style="color:#64748b;font-size:12px;">Email ini dikirim tiap Senin pagi ke Admin Viriya dan CEO, dan tidak dikirim kalau tidak ada kontrak yang perlu ditindaklanjuti.</p>
  </body>
</html>
