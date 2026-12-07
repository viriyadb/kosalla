@use('App\Support\EmailFormat')
@use('App\Support\HtmlSanitizer')
@php
    $creatorName = $ticket->creator?->name ?? 'Pengguna';
    $orgName = $ticket->organization?->name;
    $orgLine = collect([$orgName, $ticket->location?->name])->filter()->implode(' · ');
@endphp
<x-email.layout
    :preheader="$creatorName . ($orgName ? ' dari ' . $orgName : '') . ' membuat tiket baru.'"
    :ticket-number="$ticket->ticket_number"
    ribbon="Tiket baru"
    :title="$ticket->subject"
    :reason="$reason">
    <x-slot:lead><b>{{ $creatorName }}</b>@if($orgName) dari {{ $orgName }}@endif membuat tiket baru.</x-slot:lead>

    <x-email.message name="Detail masalah" :initials-of="$creatorName" :meta="EmailFormat::dateTime($ticket->created_at)">{!! HtmlSanitizer::cleanForEmail($ticket->description_html) !!}</x-email.message>

    <x-email.data :rows="[
        'Nomor tiket' => ['mono' => $ticket->ticket_number],
        'Organisasi' => $orgLine,
        'Produk' => $ticket->inventoryItem?->name,
        'Status' => ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)],
        'Prioritas' => EmailFormat::priorityLabel($ticket->priority),
        'Kategori' => $ticket->category,
        'Kata kunci' => $ticket->tagging_word,
        'Tanggal diminta' => EmailFormat::date($ticket->requested_resolution_date),
        'Perkiraan selesai' => EmailFormat::date($ticket->expected_date),
    ]" />

    <x-email.button label="Buka tiket" :url="$frontendUrl" />
</x-email.layout>
