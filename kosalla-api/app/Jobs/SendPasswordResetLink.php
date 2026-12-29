<?php

namespace App\Jobs;

use App\Models\User;
use App\Notifications\PasswordResetLinkNotification;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Password;

/**
 * Semua kerja lupa password yang bergantung pada terdaftar/tidaknya email
 * (cari user, batas 1/menit per email, buat token bcrypt, kirim email) ada di
 * sini, supaya respons HTTP untuk email terdaftar dan tidak terdaftar sama persis.
 * Status selain RESET_LINK_SENT (user tidak ada, kena batas) sengaja diabaikan.
 */
class SendPasswordResetLink implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public string $email) {}

    public function handle(): void
    {
        Password::broker()->sendResetLink(
            ['email' => User::findByEmail($this->email)?->email ?? $this->email],
            fn (User $user, string $token) => $user->notify(new PasswordResetLinkNotification($token))
        );
    }
}
