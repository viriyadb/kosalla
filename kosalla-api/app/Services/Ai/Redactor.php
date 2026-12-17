<?php

namespace App\Services\Ai;

/**
 * Sensor ringan sebelum teks dikirim ke server AI (SPEC G4 §3.3): hanya kata
 * sandi, kunci/token, dan nomor kartu. Email, HP, IP, dan nama dibiarkan
 * karena server AI milik Viriya sendiri.
 */
class Redactor
{
    public const MASK = '[DISAMARKAN]';

    private const KEYWORDS = 'password|passwd|pwd|kata\s?sandi|sandi|api[_-]?key|secret|token';

    public static function redact(string $text): string
    {
        $m = self::MASK;

        // Kunci privat PEM utuh.
        $text = preg_replace('/-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----/s', $m, $text);

        // Authorization: Bearer <token>
        $text = preg_replace('/\b(Bearer)\s+[A-Za-z0-9\-._~+\/]+=*/', '$1 ' . $m, $text);

        // "password: x", "pwd=x", "kata sandi: x" — apa pun nilainya.
        $text = preg_replace('/\b(' . self::KEYWORDS . ')(nya)?(\s*[:=]\s*)(?!\[DISAMARKAN\])\S+/iu', '$1$2$3' . $m, $text);

        // "passwordnya Admin#2026" — tanpa tanda pemisah, hanya bila nilainya mirip
        // rahasia (ada angka/simbol), supaya "reset password user kasir" tetap utuh.
        $text = preg_replace('/\b(' . self::KEYWORDS . ')(nya)?(\s+)(?=[^\s]*[^\s\p{L}])(?!\[DISAMARKAN\])\S+/iu', '$1$2$3' . $m, $text);

        // Nomor kartu: 13–19 digit (boleh dipisah spasi/strip) yang lulus Luhn.
        return preg_replace_callback('/\b(?:\d[ -]?){12,18}\d\b/', function ($match) use ($m) {
            return self::luhn(preg_replace('/\D/', '', $match[0])) ? $m : $match[0];
        }, $text);
    }

    private static function luhn(string $digits): bool
    {
        $sum = 0;
        $double = false;
        for ($i = strlen($digits) - 1; $i >= 0; $i--) {
            $d = (int) $digits[$i];
            if ($double) {
                $d *= 2;
                if ($d > 9) {
                    $d -= 9;
                }
            }
            $sum += $d;
            $double = !$double;
        }

        return $sum % 10 === 0;
    }
}
