<!doctype html>
<html>
  <body>
    <h2>{{ $subjectLine }}</h2>

    @if ($audience === 'old')
      <p>Tiket berikut <strong>tidak lagi Anda pegang</strong>. PIC sekarang: <strong>{{ $newPicName }}</strong>.</p>
    @else
      <p>Tiket berikut sekarang <strong>ditugaskan ke Anda</strong> sebagai PIC.</p>
    @endif

    <p>
      Ticket: <strong>{{ $ticket->ticket_number }}</strong><br>
      Subject: {{ $ticket->subject }}<br>
      Organisasi: {{ optional($ticket->organization)->name }}<br>
      Reporter: {{ optional($ticket->creator)->name }} ({{ optional($ticket->creator)->email }})<br>
      @if ($byUserName)
        Diatur oleh: <strong>{{ $byUserName }}</strong><br>
      @else
        Dipilih otomatis oleh sistem.<br>
      @endif
      @if ($reason)
        Alasan: <em>{{ $reason }}</em>
      @endif
    </p>

    <p>
      <a href="{{ $frontendUrl }}">Buka Ticket</a>
    </p>
  </body>
</html>
