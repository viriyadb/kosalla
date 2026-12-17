<?php

namespace App\Services\Ai;

use App\Services\Ai\Contracts\ChatClient;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Penyaring sebelum Asisten menjawab (G4 §3.4, pola ROSA guard.ts). Satu panggilan
 * yang hanya boleh menjawab satu dari tiga kata. Condong ke `lanjut`: jawaban bukan
 * label persis atau server gagal → `lanjut`, karena penjawab tetap punya aturan
 * lingkupnya sendiri.
 */
class AssistantGuard
{
    public const LABELS = ['lanjut', 'luar_lingkup', 'manipulasi'];

    /** Jawaban Asisten di riwayat penyaring dipotong segini. */
    public const ASSISTANT_CHARS = 300;

    public function __construct(private ChatClient $chat) {}

    /** @param list<array{role:string,content:string}> $messages pesan terakhir = pesan customer yang dinilai */
    public function classify(array $messages): string
    {
        // Jawaban Asisten panjang (daftar langkah, blok kode) membuat model penyaring keliru
        // menilai pertanyaan berikutnya: cukup kirim intinya. Balasan penolakan tidak diikutkan.
        // Pertanyaan yang sudah ditolak (beserta balasan penolakannya) dibuang: tanpa ini,
        // "cara membuat es cendol" lalu "lupa password" ikut terbawa dinilai luar lingkup.
        $kept = [];
        foreach (array_values($messages) as $i => $m) {
            $isBlocked = fn ($x) => $x && $x['role'] === 'assistant' && trim($x['content']) === AssistantPrompts::BLOCKED_REPLY;
            if ($isBlocked($m) || ($m['role'] === 'user' && $isBlocked($messages[$i + 1] ?? null))) {
                continue;
            }
            $kept[] = $m;
        }
        $messages = $kept;
        $messages = array_map(fn ($m) => $m['role'] === 'assistant' && mb_strlen($m['content']) > self::ASSISTANT_CHARS
            ? ['role' => 'assistant', 'content' => mb_substr($m['content'], 0, self::ASSISTANT_CHARS) . ' …']
            : $m, $messages);

        $recent = array_slice($messages, -AssistantPrompts::HISTORY_MESSAGES);
        $last = array_pop($recent);
        $earlier = $recent === [] ? '' : AssistantPrompts::history($recent) . "\n";

        $user = "<percakapan>\n{$earlier}PESAN TERAKHIR - " . ($last ? AssistantPrompts::line($last) : '')
            . "\n</percakapan>\n\nJawab dengan satu kata: lanjut, luar_lingkup, atau manipulasi.";

        try {
            $reply = trim($this->chat->complete([
                ['role' => 'system', 'content' => AssistantPrompts::GUARD],
                ['role' => 'user', 'content' => $user],
            ], ['choice' => self::LABELS]));
        } catch (Throwable $e) {
            Log::warning('Penyaring Asisten tidak tersedia; dianggap lanjut', ['error' => $e->getMessage()]);

            return 'lanjut';
        }

        return in_array($reply, self::LABELS, true) ? $reply : 'lanjut';
    }
}
