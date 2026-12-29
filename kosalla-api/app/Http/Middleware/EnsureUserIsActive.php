<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/**
 * Nonaktifkan akun (fitur 17): sesi akun nonaktif ditolak. Lapis kedua; token
 * sudah dicabut saat dinonaktifkan dan ditolak Sanctum (AppServiceProvider).
 */
class EnsureUserIsActive
{
    public const MESSAGE = 'Akun Anda dinonaktifkan. Hubungi admin Viriya.';

    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        if ($user && method_exists($user, 'isActive') && !$user->isActive()) {
            return response()->json(['message' => self::MESSAGE], 401);
        }

        return $next($request);
    }
}
