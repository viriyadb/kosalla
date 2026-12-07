<!doctype html>
<html>
  <body style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2a30;">
    <h2 style="margin:0 0 12px 0;">Buat password baru</h2>

    <p style="margin:0 0 12px 0;">Halo {{ $name }},</p>

    <p style="margin:0 0 16px 0;">
      Kami menerima permintaan membuat password baru untuk akun <b>{{ $email }}</b>.
    </p>

    <p style="margin:0 0 16px 0;">
      <a href="{{ $url }}" target="_blank"
         style="display:inline-block; padding:10px 20px; background:#0f766e; color:#ffffff; text-decoration:none; border-radius:8px; font-weight:bold;">
        Buat password baru
      </a>
    </p>

    <p style="margin:0 0 16px 0; font-size:13px; color:#5f6f75;">
      Tombol tidak bisa diklik? Buka alamat ini: <br>
      <a href="{{ $url }}" target="_blank" style="color:#0f766e; word-break:break-all;">{{ $url }}</a>
    </p>

    <p style="margin:0 0 12px 0;">
      Tautan ini berlaku 60 menit, sampai <b>{{ $expiresAt }}</b>, dan hanya bisa dipakai sekali.
    </p>

    <p style="margin:0;">Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah.</p>
  </body>
</html>
