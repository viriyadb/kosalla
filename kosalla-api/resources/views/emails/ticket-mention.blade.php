<!doctype html>
<html>
  <body>
    <h2>{{ $subjectLine }}</h2>

    <p><strong>{{ $byUserName }}</strong> menyebut Anda di catatan internal tiket berikut. PIC tiket tidak berubah.</p>

    <p>
      Ticket: <strong>{{ $ticket->ticket_number }}</strong><br>
      Subject: {{ $ticket->subject }}<br>
      Organisasi: {{ optional($ticket->organization)->name }}
    </p>

    @if ($excerpt !== '')
      <blockquote style="margin:0 0 16px;padding:8px 12px;border-left:3px solid #f59e0b;background:#fffbeb;">{{ $excerpt }}</blockquote>
    @endif

    <p style="color:#64748b;font-size:13px;">Catatan internal hanya terlihat oleh staf Viriya.</p>

    <p>
      <a href="{{ $frontendUrl }}">Buka Ticket</a>
    </p>
  </body>
</html>
