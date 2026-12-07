# Captcha Klik Implementation Plan

> **For agentic workers:** eksekusi inline (permintaan user untuk fitur kecil). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Captcha ketik di halaman masuk dan Lupa password diganti Cloudflare Turnstile yang tokennya diverifikasi server Laravel.

**Architecture:** Middleware Laravel `turnstile` di `POST /api/auth/login` dan `POST /api/auth/forgot-password` memverifikasi `captcha_token` ke siteverify Cloudflare (dilewati kalau secret kosong). Komponen React `TurnstileWidget` memuat script Cloudflare dan memberi token ke form; form mengirimnya lewat helper `login()` / `requestPasswordReset()`.

**Tech Stack:** Laravel 12 (PHPUnit, `Http::fake`), Next.js 16 / React 19, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-captcha-klik-design.md`

## Global Constraints

- Branch lokal `feat/captcha-klik` di `.worktrees/captcha-klik` (dari `feat/lupa-password`). **Jangan push.** Commit dengan identitas git user, tanpa atribusi Claude.
- Pesan captcha ditolak (persis): `Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.`
- Field body: `captcha_token`. Env server: `TURNSTILE_SECRET_KEY`. Env web: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
- Secret dan token tidak pernah masuk log.
- Perintah test API dan WEB sama dengan PLAN lupa password (`docs/superpowers/plans/2026-12-02-lupa-password.md`, Global Constraints).

## Task 1: Middleware VerifyTurnstile (API)

**Files:** create `kosalla-api/app/Http/Middleware/VerifyTurnstile.php`, `kosalla-api/tests/Feature/Auth/TurnstileTest.php`; modify `config/services.php`, `bootstrap/app.php` (alias `turnstile`), `routes/api.php`, `.env.example`.

- [ ] Test dulu (`TurnstileTest`): secret diisi lewat `config()`; `Http::fake` siteverify.
  - login token sah → 200 + token; body ke Cloudflare berisi secret/response/remoteip
  - login tanpa token → 422 pesan captcha, `Http::assertNothingSent()`
  - Cloudflare `success:false` → 422, walau password benar
  - Cloudflare error koneksi → 422
  - forgot-password token sah → 200 dan job di-dispatch; `success:false` → 422 dan job tidak di-dispatch
  - secret kosong → login tanpa token tetap 200
- [ ] Jalankan, pastikan gagal. Implementasi. Jalankan `--filter TurnstileTest` lalu seluruh `tests/Feature/Auth`. Commit `feat(api): verifikasi captcha Turnstile di login dan lupa password`.

## Task 2: Komponen TurnstileWidget (WEB)

**Files:** create `apps/client/src/components/TurnstileWidget.tsx` + `.test.tsx`.

- [ ] Test dengan `window.turnstile` palsu (`render`, `reset`, `remove`): tanpa site key → tidak render apa-apa; dengan site key → `turnstile.render` dipanggil dengan sitekey + language `id`; callback → `onToken(token)`; expired/error → `onToken(null)`; `resetKey` berubah → `turnstile.reset` + `onToken(null)`.
- [ ] Implementasi (script dimuat sekali, `render=explicit`). Commit `feat(web): komponen TurnstileWidget`.

## Task 3: Form masuk dan Lupa password (WEB)

**Files:** modify `lib/auth.ts`, `lib/password-reset.ts`, `app/(auth)/login/login-form.tsx`, `app/(auth)/forgot-password/forgot-password-form.tsx` + test; create `app/(auth)/login/login-form.test.tsx`; delete `lib/captcha.ts`, `lib/captcha.test.ts`.

- [ ] Test form (widget di-mock: tombol "Saya bukan robot" yang memanggil `onToken("tok-1")`, catat `resetKey`): tombol nonaktif sebelum token; token terkirim ke helper; gagal → `resetKey` naik dan tombol nonaktif lagi; tanpa site key → bisa kirim tanpa token.
- [ ] Implementasi; hapus captcha lama. Jalankan seluruh vitest + `tsc --noEmit`. Commit `feat(web): captcha klik di halaman masuk dan lupa password`.

## Task 4: Deploy dan ledger

- [ ] `deploy.yml`: `NEXT_PUBLIC_TURNSTILE_SITE_KEY: ${{ vars.TURNSTILE_SITE_KEY }}`. Commit `chore: site key Turnstile di build deploy`.
- [ ] Ledger `.superpowers/sdd/progress.md` (checkout utama, tidak di-commit) + memori.
