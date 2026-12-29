<?php

namespace Tests\Feature\Auth;

use Illuminate\Support\Facades\Hash;
use Tests\Feature\ApiTestCase;

/** POST /api/auth/change-password — dipakai formulir "Ganti kata sandi" di Profil. */
class ChangePasswordTest extends ApiTestCase
{
    private const LAMA = 'Lama-1234';

    private function kirim(string $lama, string $baru, ?string $ulang = null)
    {
        return $this->postJson('/api/auth/change-password', [
            'current_password' => $lama, 'password' => $baru, 'password_confirmation' => $ulang ?? $baru,
        ]);
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->actingAs($this->userWithRole('custstaff', ['password' => Hash::make(self::LAMA)]), 'sanctum');
    }

    public function test_kata_sandi_lama_salah_ditolak_dengan_pesan_indonesia(): void
    {
        $this->kirim('Salah-1234', 'Baru-12345')->assertStatus(422)
            ->assertJsonPath('errors.current_password.0', 'Kata sandi lama salah.');
        $this->assertTrue(Hash::check(self::LAMA, auth()->user()->fresh()->password));
    }

    public function test_ulangan_berbeda_ditolak_dengan_pesan_indonesia(): void
    {
        $this->kirim(self::LAMA, 'Baru-12345', 'Beda-12345')->assertStatus(422)
            ->assertJsonPath('errors.password.0', 'Ulangan kata sandi baru tidak sama.');
    }

    /** Syarat yang ditulis di formulir: huruf besar, huruf kecil, angka, simbol. */
    public function test_syarat_kata_sandi_baru(): void
    {
        foreach (['Br-1234', 'baru-12345', 'BARU-12345', 'Baru-abcde', 'Baru12345'] as $lemah) {
            $this->kirim(self::LAMA, $lemah)->assertStatus(422)->assertJsonValidationErrors('password');
        }
    }

    public function test_berhasil_mengganti(): void
    {
        $this->kirim(self::LAMA, 'Baru-12345')->assertOk();
        $this->assertTrue(Hash::check('Baru-12345', auth()->user()->fresh()->password));
    }
}
