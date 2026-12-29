@use('App\Support\EmailFormat')
@php
    $orgLine = collect([$ticket->organization?->name, $ticket->location?->name])->filter()->implode(' · ');
@endphp
<x-email.layout
    :preheader="$preheader"
    :ticket-number="$ticket->ticket_number"
    ribbon="Tiket dipindah ke tim Anda"
    :title="$ticket->subject"
    :reason="$reason">
    <x-slot:lead><b>{{ $byUserName }}</b> memindahkan tiket ini dari <b>{{ $fromTeamName }}</b> ke <b>{{ $toTeamName }}</b>.</x-slot:lead>

    <x-email.message name="Alasan" :initials-of="$byUserName" :meta="$byUserName . ($transferredAt ? ' · ' . $transferredAt : '')">{!! nl2br(e($note)) !!}</x-email.message>

    <x-email.data :rows="[
        'Nomor tiket' => ['mono' => $ticket->ticket_number],
        'Organisasi' => $orgLine,
        'Produk' => $ticket->inventoryItem?->name,
        'Status' => ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)],
        'Prioritas' => EmailFormat::priorityLabel($ticket->priority),
        'Pelapor' => $ticket->creator?->name,
    ]" />

    <x-email.button label="Buka tiket" :url="$frontendUrl" />
</x-email.layout>
