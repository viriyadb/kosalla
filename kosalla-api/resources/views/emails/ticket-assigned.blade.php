@use('App\Support\EmailFormat')
@use('App\Support\HtmlSanitizer')
@php
    $isOld = $audience === 'old';
    $creatorName = $ticket->creator?->name;
@endphp
<x-email.layout
    :preheader="$preheader"
    :ticket-number="$ticket->ticket_number"
    :ribbon="$isOld ? 'PIC dialihkan' : 'Tiket ditugaskan ke Anda'"
    :title="$ticket->subject"
    :reason="$reasonLine">
    <x-slot:lead>@if($isOld)Tiket ini tidak lagi Anda pegang. PIC sekarang: <b>{{ $newPicName ?: '-' }}</b>.@else Tiket dari <b>{{ $ticket->organization?->name ?: 'customer' }}</b> sekarang Anda pegang sebagai PIC.@endif
        @if($byUserName) Diatur oleh <b>{{ $byUserName }}</b>.@else Dipilih otomatis oleh sistem.@endif</x-slot:lead>

    @if(! $isOld && trim(strip_tags((string) $ticket->description_html)) !== '')
        <x-email.message name="Detail masalah" :initials-of="$creatorName" :meta="EmailFormat::dateTime($ticket->created_at)">{!! HtmlSanitizer::cleanForEmail($ticket->description_html) !!}</x-email.message>
    @endif

    @if($reason)
        <x-email.message name="Alasan" :initials-of="$byUserName ?? 'Sistem'" :meta="$byUserName ?? 'Sistem'">{{ $reason }}</x-email.message>
    @endif

    <x-email.data :rows="[
        'Nomor tiket' => ['mono' => $ticket->ticket_number],
        'Status' => ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)],
        'Prioritas' => EmailFormat::priorityLabel($ticket->priority),
        'Divisi' => $ticket->teamGroup?->name,
        'Pelapor' => $creatorName,
    ]" />

    <x-email.button label="Buka tiket" :url="$frontendUrl" />
</x-email.layout>
