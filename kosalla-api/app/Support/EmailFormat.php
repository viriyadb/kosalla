<?php

namespace App\Support;

use App\Models\Ticket;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;

/**
 * Format teks untuk email (desain B "Kop warna", fitur Tampilan email baru).
 * Semua waktu ditampilkan dalam WIB walau aplikasi berjalan di UTC.
 */
class EmailFormat
{
    private const TZ = 'Asia/Jakarta';

    private const STATUS = [
        'open' => 'Open',
        'in_progress' => 'In Progress',
        'resolved' => 'Resolved',
        'closed' => 'Closed',
        'pending' => 'Pending',
    ];

    private const PRIORITY = [
        'low' => 'Rendah',
        'normal' => 'Normal',
        'medium' => 'Sedang',
        'high' => 'Tinggi',
        'urgent' => 'Mendesak',
    ];

    /** `21 Nov 2026, 09.14 WIB` */
    public static function dateTime(?CarbonInterface $at): ?string
    {
        if (! $at) {
            return null;
        }

        return $at->copy()->timezone(self::TZ)->locale('id')->translatedFormat('j M Y, H.i') . ' WIB';
    }

    /**
     * `24 Nov 2026`. Kolom tanggal (tanpa jam) disimpan apa adanya, jadi tidak
     * digeser zona waktu supaya tanggalnya tidak mundur/maju sehari.
     */
    public static function date(?CarbonInterface $at): ?string
    {
        if (! $at) {
            return null;
        }

        return $at->copy()->locale('id')->translatedFormat('j M Y');
    }

    /** `4 hari 6 jam`, `3 jam 5 menit`, `12 menit` (sama dengan Ringkasan tiket). */
    public static function duration(CarbonInterface $from, CarbonInterface $to): string
    {
        $total = max(0, $to->getTimestamp() - $from->getTimestamp());
        $days = intdiv($total, 86400);
        $hours = intdiv($total % 86400, 3600);
        $minutes = intdiv($total % 3600, 60);

        if ($days) {
            return $hours ? "{$days} hari {$hours} jam" : "{$days} hari";
        }
        if ($hours) {
            return $minutes ? "{$hours} jam {$minutes} menit" : "{$hours} jam";
        }

        return "{$minutes} menit";
    }

    /** Huruf pertama dua kata pertama, huruf besar. Kosong → `?`. */
    public static function initials(?string $name): string
    {
        $words = preg_split('/\s+/u', trim((string) $name), -1, PREG_SPLIT_NO_EMPTY);
        if (! $words) {
            return '?';
        }

        return mb_strtoupper(implode('', array_map(
            fn ($w) => mb_substr($w, 0, 1),
            array_slice($words, 0, 2)
        )));
    }

    public static function statusLabel(?string $status): ?string
    {
        $key = strtolower(trim((string) $status));
        if ($key === '') {
            return null;
        }

        return self::STATUS[$key] ?? Str::title(str_replace('_', ' ', $key));
    }

    /** Nada pil status: `open` (biru muda) atau `other` (abu). */
    public static function statusTone(?string $status): string
    {
        return strtolower(trim((string) $status)) === 'open' ? 'open' : 'other';
    }

    public static function priorityLabel(?string $priority): ?string
    {
        $key = strtolower(trim((string) $priority));
        if ($key === '') {
            return null;
        }

        return self::PRIORITY[$key] ?? Str::ucfirst(str_replace('_', ' ', $key));
    }

    /** Teks polos dari HTML isi pesan (untuk preheader), dipotong `$max` huruf + `…`. */
    public static function snippet(?string $html, int $max = 140): string
    {
        $html = preg_replace('/<(br|\/p|\/div|\/li)\b[^>]*>/i', ' ', (string) $html);
        $text = html_entity_decode(strip_tags((string) $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = trim(preg_replace('/\s+/u', ' ', str_replace("\u{00A0}", ' ', $text)));

        if (mb_strlen($text) <= $max) {
            return $text;
        }

        return rtrim(mb_substr($text, 0, $max)) . '…';
    }

    /** Asal pengirim: `Viriya` untuk staf internal, selain itu nama organisasinya. */
    public static function senderOrigin(?object $user, ?string $fallbackOrg): string
    {
        if ($user && self::isInternal($user)) {
            return 'Viriya';
        }

        $org = $user?->organization?->name;

        return (string) ($org ?: $fallbackOrg ?: 'Customer');
    }

    public static function isInternal(?object $user): bool
    {
        return in_array((int) ($user?->master_role_id ?? 0), [1, 2], true);
    }

    /**
     * Kalimat "kenapa Anda menerima email ini" untuk email tiket, dari peran
     * penerima terhadap tiket. Urutan: PIC → pelapor → staf Viriya → pengguna org.
     */
    public static function ticketReason(object $notifiable, Ticket $ticket): string
    {
        $id = (int) ($notifiable->id ?? 0);
        $org = $ticket->organization?->name;
        $prefix = 'Anda menerima email ini karena Anda ';

        if ($id > 0 && $id === (int) $ticket->assigned_to) {
            return $prefix . 'PIC tiket ini.';
        }
        if ($id > 0 && $id === (int) $ticket->created_by) {
            return $prefix . 'pelapor tiket ini.';
        }
        if (self::isInternal($notifiable)) {
            return $prefix . ($org ? "staf Viriya yang menangani tiket {$org}." : 'staf Viriya yang menangani tiket ini.');
        }

        return $prefix . ($org ? "pengguna {$org}." : 'terkait dengan tiket ini.');
    }

    /** URL tiket di aplikasi web (tidak berubah dari sebelumnya). */
    public static function ticketUrl(Ticket $ticket): string
    {
        return rtrim((string) config('app.frontend_url', ''), '/') . "/portal/tickets/{$ticket->id}";
    }
}
