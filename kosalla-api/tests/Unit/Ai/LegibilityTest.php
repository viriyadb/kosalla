<?php

namespace Tests\Unit\Ai;

use App\Services\Ai\Legibility;
use PHPUnit\Framework\TestCase;

/** Cek keterbacaan teks hasil baca dokumen (cara ROSA): lapisan teks rusak terbaca sebagai simbol. */
class LegibilityTest extends TestCase
{
    public function test_teks_biasa_terbaca(): void
    {
        $this->assertTrue(Legibility::isLegible('Transaksi ditolak karena rekening penerima tidak aktif. Hubungi bank penerima.', 5));
    }

    public function test_sup_simbol_dari_font_rusak_tidak_terbaca(): void
    {
        $this->assertFalse(Legibility::isLegible('%( 2 %(%3. /(((1&/& $#!@ ^&*( )(*& %$#@ !@#$ ^&*() _+{} :"<>?', 5));
    }

    public function test_tabel_angka_bukan_sampah(): void
    {
        $this->assertTrue(Legibility::isLegible("| 2026 | 1.250,50 | 35% | (12) |\n| --- | --- | --- | --- |\n| 2027 | 980 | 12:30 | +4 |", 5));
    }

    public function test_halaman_terlalu_pendek_untuk_dinilai_dianggap_terbaca(): void
    {
        $this->assertTrue(Legibility::isLegible('%( &/', 5));
    }

    public function test_entitas_html_tidak_dihitung_sebagai_kata(): void
    {
        $this->assertFalse(Legibility::isLegible('&amp; &amp; &amp; &amp; &amp; &amp;', 5));
    }

    public function test_teks_campuran_mayoritas_kata_terbaca(): void
    {
        $this->assertTrue(Legibility::isLegible('Kode U258 berarti saldo => tidak cukup !!! segera cek rekening', 5));
    }
}
