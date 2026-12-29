<?php

namespace App\Rules;

use App\Models\User;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** Email pengguna unik tanpa membedakan huruf besar/kecil. */
class UniqueEmail implements ValidationRule
{
    public function __construct(private ?User $except = null) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        // Email tidak diubah: akun kembar lama tetap bisa diedit.
        if (! is_string($value) || $value === $this->except?->email) {
            return;
        }

        if (User::emailMatches($value)->when($this->except, fn ($q) => $q->whereKeyNot($this->except->id))->exists()) {
            $fail('validation.unique')->translate();
        }
    }
}
