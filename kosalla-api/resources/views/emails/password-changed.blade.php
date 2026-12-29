@php($firstName = \Illuminate\Support\Str::before(trim((string) $name), ' ') ?: 'Anda')
<x-email.layout
    :preheader="'Password akun Anda diganti pada ' . $changedAt . '.'"
    ribbon="Akun Kosalla"
    no-ticket
    title="Password Anda baru saja diganti"
    reason="Email ini dikirim karena password akun Anda diganti lewat fitur lupa password.">
    <x-slot:lead>Halo {{ $firstName }}, password akun Kosalla <b>{{ $email }}</b> diganti pada <b>{{ $changedAt }}</b>. Semua perangkat yang sedang masuk sudah dikeluarkan.</x-slot:lead>

    <x-email.button label="Masuk ke Kosalla" :url="$loginUrl" />

    <x-email.text>Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya.</x-email.text>
</x-email.layout>
