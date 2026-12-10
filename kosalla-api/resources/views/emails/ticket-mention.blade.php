@use('App\Support\EmailFormat')
@use('App\Support\HtmlSanitizer')
<x-email.layout
    :preheader="$preheader"
    :ticket-number="$ticket->ticket_number"
    :internal="true"
    :title="$ticket->subject"
    :reason="$reason">
    <x-slot:lead><b>{{ $byUserName }}</b> menyebut Anda di catatan internal tiket @if($ticket->organization?->name)<b>{{ $ticket->organization->name }}</b>@else ini @endif. PIC tiket tidak berubah.</x-slot:lead>

    <x-email.message :internal="true" :name="$byUserName" :meta="'catatan internal' . (($at = EmailFormat::dateTime($comment->created_at)) ? ' · ' . $at : '')">{!! HtmlSanitizer::cleanForEmail($comment->body) !!}</x-email.message>

    <x-email.data :rows="[
        'Status' => ['pill' => EmailFormat::statusLabel($ticket->status), 'tone' => EmailFormat::statusTone($ticket->status)],
        'PIC' => $ticket->assignee?->name,
    ]" />

    <x-email.button label="Buka tiket" :url="$frontendUrl" />
</x-email.layout>
