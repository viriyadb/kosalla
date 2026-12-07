@use('App\Support\EmailFormat')
@use('App\Support\HtmlSanitizer')
@php
    $lastName = $lastMessage?->user?->name ?? 'pengguna';
    $lastAt = $lastMessage ? EmailFormat::dateTime($lastMessage->created_at) : null;
    $creatorName = $ticket->creator?->name;
@endphp
<x-email.layout
    :preheader="$preheader"
    :ticket-number="$ticket->ticket_number"
    ribbon="Tiket ditutup"
    :title="$ticket->subject"
    :reason="$reason">
    <x-slot:lead>Tiket ini sudah ditutup{!! $closerName ? ' oleh <b>' . e($closerName) . '</b>' : '' !!} pada {{ $closedAt }}.</x-slot:lead>

    @if($lastMessage)
        <x-email.message :name="'Pesan terakhir dari ' . $lastName" :initials-of="$lastName" :meta="$lastOrigin . ($lastAt ? ' · ' . $lastAt : '')">{!! HtmlSanitizer::cleanForEmail($lastMessage->body) !!}</x-email.message>
    @endif

    <x-email.data :rows="[
        'Status' => ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)],
        'Dibuat' => $createdAt . ($creatorName ? ' oleh ' . $creatorName : ''),
        'Lama penanganan' => $duration,
    ]" />

    <x-email.button label="Lihat tiket" :url="$frontendUrl" />

    <x-email.text>Masalahnya muncul lagi? Buat tiket baru dan sebutkan nomor <b>{{ $ticket->ticket_number }}</b>.</x-email.text>
</x-email.layout>
