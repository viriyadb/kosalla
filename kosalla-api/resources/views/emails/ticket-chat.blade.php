@use('App\Support\EmailFormat')
@use('App\Support\HtmlSanitizer')
@php
    $sentAt = EmailFormat::dateTime($comment->created_at);
    $meta = $isInternal ? 'catatan internal' : ($isSelf ? 'Anda' : $origin);
    $status = ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)];
@endphp
<x-email.layout
    :preheader="$preheader"
    :ticket-number="$ticket->ticket_number"
    :ribbon="$isSelf ? 'Balasan terkirim' : 'Balasan baru'"
    :internal="$isInternal"
    :title="$ticket->subject"
    :reason="$reason">
    <x-slot:lead>@if($isSelf && $isInternal)Catatan internal Anda di tiket @if($orgName)<b>{{ $orgName }}</b>@else ini @endif sudah tersimpan.@elseif($isSelf)Balasan Anda di tiket @if($orgName)<b>{{ $orgName }}</b>@else ini @endif sudah terkirim ke customer.@elseif($isInternal)<b>{{ $authorName }}</b> menulis catatan internal di tiket {{ $orgName ?: 'ini' }}.@else<b>{{ $authorName }}</b> dari {{ $origin }} membalas tiket ini.@endif</x-slot:lead>

    <x-email.message :name="$authorName" :meta="$meta . ($sentAt ? ' · ' . $sentAt : '')" :internal="$isInternal">{!! HtmlSanitizer::cleanForEmail($comment->body) !!}</x-email.message>

    <x-email.articles :articles="$articles ?? []" />

    @if(! $isInternal)
        <x-email.data :rows="$isSelf
            ? ['Status' => $status, 'Pelapor' => $ticket->creator?->name]
            : ['Status' => $status, 'PIC' => $ticket->assignee?->name]" />
    @endif

    <x-email.button :label="(! $isSelf && ! $isInternal) ? 'Balas di Kosalla' : 'Buka tiket'" :url="$frontendUrl" />
</x-email.layout>
