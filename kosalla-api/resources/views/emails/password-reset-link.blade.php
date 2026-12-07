@php($firstName = \Illuminate\Support\Str::before(trim((string) $name), ' ') ?: 'Anda')
<x-email.layout
    preheader="Tautan berlaku 60 menit dan hanya bisa dipakai sekali."
    ribbon="Akun Kosalla"
    no-ticket
    title="Buat password baru"
    reason="Email ini dikirim karena ada permintaan lupa password di halaman masuk Kosalla.">
    <x-slot:lead>Halo {{ $firstName }}, kami menerima permintaan membuat password baru untuk akun <b>{{ $email }}</b>.</x-slot:lead>

    <x-email.button label="Buat password baru" :url="$url" />

    <x-email.text>Tautan ini berlaku 60 menit, sampai <b>{{ $expiresAt }}</b>, dan hanya bisa dipakai sekali.<br><br>Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah.</x-email.text>
</x-email.layout>
