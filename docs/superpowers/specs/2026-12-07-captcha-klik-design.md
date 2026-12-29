# Captcha klik (fitur 8, fase 2) — desain

Status: disetujui lewat brainstorming 2026-12-07 ("boleh untuk cloudflare turnstile kalo gratis", "gas pengerjaan").
Mockup acuan: mockup gelombang 1, fitur 8 (`docs/kosalla-fase-2/prototipe/12-mockup-gelombang-1.html` di checkout utama).
Branch: `feat/captcha-klik`, dibuat dari `feat/lupa-password` karena form Lupa password baru ada di sana.

## Kenapa

Captcha di halaman masuk dan Lupa password sekarang berupa kode yang diketik. Kodenya dibuat dan dicocokkan hanya di browser (`apps/client/src/lib/captcha.ts`), dan server tidak pernah memeriksanya. Bot yang langsung memanggil `POST /api/auth/login` atau `POST /api/auth/forgot-password` tidak terhalang sama sekali. User juga harus mengetik kode yang kadang sulit dibaca.

## Tujuan

- Captcha cukup diklik (kotak "Saya bukan robot" dari Cloudflare Turnstile, sering lolos otomatis).
- Server Laravel memeriksa hasil captcha ke Cloudflare sebelum mengecek password atau mengirim email reset. Tanpa token yang sah, permintaan ditolak.

## Bukan tujuan

- Batas percobaan login, kunci akun, atau OTP.
- Captcha di halaman lain (Buat password baru, form tiket, dan lain-lain). User: "mungkin udh itu aja".
- Captcha yang hanya muncul setelah beberapa kali gagal. Captcha selalu tampil.

## Gagal kalau (anti-goal)

- Permintaan login atau lupa password tanpa token yang sah tetap diproses.
- Satu token dipakai berkali-kali. Turnstile sendiri menolak token yang sudah diverifikasi, dan FE harus meminta token baru setelah setiap percobaan.
- Secret key ikut terkirim ke browser atau tercatat di log.
- Semua user terkunci karena konfigurasi belum diisi (lihat "Kalau belum dikonfigurasi").

## Kondisi kode sekarang (fakta, dicek 2026-12-07 di `feat/lupa-password`)

- `kosalla-api/routes/api.php`: grup publik `auth` berisi `POST /login` (`AuthController::login`, `App\Http\Requests\Ticket\LoginRequest`), `POST /forgot-password` dan `POST /reset-password` (keduanya `throttle:password-reset`).
- `AuthController::login` langsung mencari user lalu `Hash::check`. Gagal → 422 `Invalid credentials`.
- `PasswordResetController::forgot` memvalidasi email, mencatat log `password.forgot.requested`, lalu `SendPasswordResetLink::dispatch`.
- `kosalla-api/config/services.php` belum punya entri captcha. Belum ada pemakaian `Http::` di aplikasi.
- FE: `login-form.tsx` dan `forgot-password-form.tsx` memakai `generateCaptchaCode` dan `renderCaptchaImage` dari `lib/captcha.ts` (beserta `captcha.test.ts`). `lib/secure-random.ts` juga dipakai `ToastContext.tsx`, jadi tetap ada.
- FE: `login()` di `lib/auth.ts` dan `requestPasswordReset()` di `lib/password-reset.ts` memanggil Laravel langsung lewat `API_BASE`.
- Build FE di GitHub Actions (`.github/workflows/deploy.yml`) mengisi `NEXT_PUBLIC_*` lewat blok `env:`. Variabel `NEXT_PUBLIC_*` ditanam saat build, bukan dibaca saat jalan.
- Tidak ada Content-Security-Policy di Next (`next.config.mjs`), jadi script Cloudflare tidak terblokir.

## Desain

### Server (Laravel)

- Konfigurasi `services.turnstile`:
  - `secret` dari env `TURNSTILE_SECRET_KEY`;
  - `verify_url` tetap `https://challenges.cloudflare.com/turnstile/v0/siteverify`;
  - `timeout` 5 detik.
- Middleware baru `VerifyTurnstile` (alias `turnstile`) dipasang di `POST /auth/login` dan `POST /auth/forgot-password`, sebelum controller.
  - Token dibaca dari field body `captcha_token`.
  - Token kosong → 422 tanpa memanggil Cloudflare.
  - Ada token → `POST` form ke `verify_url` dengan `secret`, `response`, dan `remoteip` (IP permintaan). Lolos hanya kalau jawabannya `success: true`.
  - Gagal (jawaban `success: false`, Cloudflare tidak bisa dihubungi, timeout, atau jawaban bukan JSON) → 422 `{"message": "Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi."}`.
  - Log `captcha.failed` mencatat IP, rute, dan `error-codes` dari Cloudflare. Token dan secret tidak pernah dicatat.
- **Kalau belum dikonfigurasi** (`TURNSTILE_SECRET_KEY` kosong): middleware melewatkan pemeriksaan dan mencatat log `warning` `captcha.not_configured`. Ini supaya deploy yang lupa mengisi env tidak mengunci semua user, termasuk Admin. *(Keputusan Claude; risikonya captcha diam-diam tidak aktif, jadi masuk checklist deploy.)*
- `.env.example` API ditambah `TURNSTILE_SECRET_KEY=`, dengan catatan kunci uji Cloudflare untuk lokal.

### Browser (Next.js)

- Komponen `TurnstileWidget` (`apps/client/src/components/TurnstileWidget.tsx`):
  - memuat `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` sekali per halaman;
  - merender widget dengan `sitekey` dari `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `language: "id"`, dan `theme: "light"`;
  - memberi tahu induknya lewat `onToken(token | null)`: token saat lolos, `null` saat kedaluwarsa (sekitar 5 menit) atau error;
  - induk bisa meminta reset (token baru) lewat `ref`/`resetKey`.
- **Login dan Lupa password:**
  - kolom captcha ketik beserta tombol Refresh dihapus, diganti widget di posisi yang sama;
  - tombol Masuk / Kirim tautan reset nonaktif sampai ada token;
  - token dikirim sebagai `captcha_token`;
  - setelah setiap percobaan yang gagal (password salah, captcha ditolak server, error jaringan), widget di-reset supaya token berikutnya baru.
- `login(email, password, captchaToken?)` dan `requestPasswordReset(email, captchaToken?)` menambahkan `captcha_token` ke body kalau ada.
- **Kalau `NEXT_PUBLIC_TURNSTILE_SITE_KEY` kosong:** widget tidak dirender dan tombol tidak menunggu token, sejalan dengan server yang melewatkan pemeriksaan. *(Keputusan Claude.)*
- `lib/captcha.ts` dan `lib/captcha.test.ts` dihapus.
- `deploy.yml`: `NEXT_PUBLIC_TURNSTILE_SITE_KEY: ${{ vars.TURNSTILE_SITE_KEY }}`. Site key bukan rahasia, jadi cukup disimpan sebagai *repository variable*.

### Pesan yang dilihat user

- Captcha ditolak server: `Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.`
- Password salah: tetap seperti sekarang (`Invalid credentials` dari server). Tidak diubah di fitur ini.

## Yang harus disiapkan user

1. Buat akun Cloudflare (gratis), menu **Turnstile** → **Add widget**, domain `kosalla.viriyadb.com` (dan `localhost` untuk coba lokal), mode **Managed**.
2. **Site key** → GitHub repo *Settings → Secrets and variables → Actions → Variables* → `TURNSTILE_SITE_KEY`. Untuk lokal: `apps/client/.env.local` → `NEXT_PUBLIC_TURNSTILE_SITE_KEY=…`.
3. **Secret key** → `.env` API di server cPanel → `TURNSTILE_SECRET_KEY=…` (lalu `php artisan config:cache` kalau config di-cache).
4. Untuk coba lokal tanpa akun, bisa memakai kunci uji resmi Cloudflare: site key `1x00000000000000000000AA` dan secret `1x0000000000000000000000000000000AA` (selalu lolos).

## Test

- **API (PHPUnit, `Http::fake`):**
  - login dan lupa password dengan token sah → diproses seperti biasa;
  - token kosong → 422 tanpa panggilan ke Cloudflare;
  - Cloudflare menjawab `success: false` → 422 dan password tidak dicek (user dengan password benar tetap ditolak);
  - Cloudflare timeout atau error → 422;
  - secret kosong → dilewati;
  - body permintaan ke Cloudflare berisi `secret`, `response`, dan `remoteip`.
- **WEB (Vitest):**
  - tombol nonaktif sebelum token ada;
  - token terkirim ke helper;
  - widget di-reset setelah gagal;
  - tanpa site key, form bisa dikirim tanpa token.
  `TurnstileWidget` di-mock di test form; komponennya sendiri dites dengan `window.turnstile` palsu.

## Revisi 2026-12-10: Google reCAPTCHA v2, bukan Cloudflare

Dari uji gabungan, user minta captcha "sama seperti ITAM, tinggal klik, tapi bukan dari Cloudflare". ITAM memakai
Google reCAPTCHA v2 (kotak centang "Saya bukan robot"). Alur tidak berubah: kotak di login dan lupa password,
token di field `captcha_token`, server memverifikasi ke `https://www.google.com/recaptcha/api/siteverify`,
kunci kosong = pemeriksaan dilewati.

- Web: `components/CaptchaWidget.tsx` (dulu `TurnstileWidget`), env `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`, skrip `api.js?render=explicit&hl=id`.
- API: middleware `VerifyCaptcha` (alias `captcha`, dulu `turnstile`), env `RECAPTCHA_SECRET_KEY`, config `services.captcha`.
- Deploy: repository variable `RECAPTCHA_SITE_KEY`, `.env` API `RECAPTCHA_SECRET_KEY`. Kunci dibuat di
  https://www.google.com/recaptcha/admin (tipe v2 "Saya bukan robot"), daftarkan domain produksi.
- Uji lokal: kunci uji Google `6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI` (site) / `6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe` (secret), selalu lolos.
