<?php

namespace App\Notifications;

use App\Models\SlaSetting;
use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Carbon;

/** Ringkasan harian tiket untuk CEO (revisi pasca-E2E B8b). Email per tiket tetap terkirim. */
class CeoDailyDigestNotification extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param  array{counts: array<string,int>, attention: list<array<string,mixed>>}  $digest  dari CeoDigestService::build() */
    public function __construct(public array $digest, public CarbonInterface $day) {}

    public function via($notifiable): array
    {
        return ['mail'];
    }

    public function toMail($notifiable): MailMessage
    {
        $day = Carbon::instance($this->day)->setTimezone(SlaSetting::TIMEZONE)->locale('id');
        $c = $this->digest['counts'];

        return (new MailMessage)
            ->subject('[Kosalla] Ringkasan tiket ' . $day->translatedFormat('j M Y'))
            ->view('emails.ceo-digest', [
                'title'     => 'Tiket hari ini · ' . $day->translatedFormat('l, j M Y'),
                'counts'    => $c,
                'attention' => $this->digest['attention'],
                'url'       => rtrim((string) config('app.frontend_url', ''), '/') . '/portal',
                'preheader' => "Tiket baru {$c['new']} · selesai {$c['closed']} · masih terbuka {$c['open']} · lewat target {$c['late']}.",
            ]);
    }
}
