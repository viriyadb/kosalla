# Lupa Password Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** User Kosalla (semua peran) bisa membuat password baru sendiri lewat tautan email, tanpa membocorkan email mana yang terdaftar.

**Architecture:** Dua rute publik baru di Laravel (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) memakai password broker bawaan dan satu rate limiter per IP. Semua kerja yang bergantung pada terdaftar/tidaknya email jalan di job antrean. Next.js mendapat dua halaman publik (`/forgot-password`, `/reset-password`) plus helper di `src/lib`.

**Tech Stack:** Laravel 12 (PHP 8.4, PHPUnit, Postgres test DB), Sanctum, Next.js 16 / React 19, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-02-lupa-password-design.md`

## Global Constraints

- Branch lokal `feat/lupa-password` di `.worktrees/lupa-password`. **Jangan push.** Commit dengan identitas git user; tanpa `Co-Authored-By`, tanpa nama/email Claude/Anthropic, tanpa "Generated with".
- Semua teks yang dilihat user berbahasa Indonesia, persis seperti di bawah.
- Pesan forgot-password (selalu sama): `Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim. Tautan berlaku 60 menit dan hanya bisa dipakai sekali.`
- Pesan tautan tidak berlaku: `Tautan ini sudah tidak berlaku. Minta tautan baru.`
- Pesan sukses reset: `Password sudah diganti. Silakan masuk dengan password baru.`
- Pesan batas IP: `Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam N menit.` (N = sisa detik dibagi 60, dibulatkan ke atas, minimal 1)
- Batas per IP: 10 permintaan per 15 menit, satu limiter bernama `password-reset` dipakai kedua rute (bucket bersama). Batas per email: 1 per menit (`throttle` 60 bawaan broker, jangan diubah). Masa berlaku token: 60 menit (`auth.passwords.users.expire`, jangan diubah).
- Aturan password: `Password::min(8)->mixedCase()->numbers()->symbols()` + `confirmed`, sama dengan `AuthController::changePassword`.
- Waktu di email: zona `Asia/Jakarta`, format `j M Y, H.i` dengan locale `id` lalu ` WIB` (contoh `2 Des 2026, 11.40 WIB`). Aplikasi tetap UTC.
- URL reset: `rtrim(config('app.frontend_url'), '/') . '/reset-password?token=' . urlencode($token) . '&email=' . urlencode($email)`.
- Tidak menambah `trustProxies`.
- Perintah test API (Docker Desktop harus menyala):
  ```bash
  docker start kosalla-test-pg
  cd kosalla-api
  PHP=/c/Users/Name/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.NTS.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe
  export DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test
  PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" "$PHP" artisan migrate --env=testing --force   # sekali, kalau DB test belum ter-migrate
  "$PHP" artisan test --filter <NamaTest>
  ```
- Perintah test WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>`; typecheck `npx tsc --noEmit`.

## Review Focus

1. Email dengan spasi di depan/belakang (`" hendra@mitraagro.co.id "`) harus diperlakukan sama dengan tanpa spasi → test di Task 2.
2. Checklist FE bilang lolos tapi server menolak (simbol = spasi/tanda baca, huruf non-ASCII, panjang dihitung per karakter) → test paritas di Task 5 dan `Kasir 2026` diterima server di Task 3.
3. Tautan lama setelah user meminta tautan baru harus mati → test di Task 3.
4. Email ber-`+` (`andi+test@viriya.co.id`) harus selamat di URL dan saat dibaca FE → test di Task 1 dan Task 6.
5. Klik simpan dua kali / tautan dipakai ulang → test di Task 3.

---

### Task 1: Email tautan reset

**Files:**
- Create: `kosalla-api/app/Notifications/PasswordResetLinkNotification.php`
- Create: `kosalla-api/resources/views/emails/password-reset-link.blade.php`
- Test: `kosalla-api/tests/Feature/Auth/PasswordResetLinkNotificationTest.php`

**Interfaces:**
- Produces: `new PasswordResetLinkNotification(string $token)`; `public function resetUrl(object $notifiable): string`; `via()` → `['mail']`; **tidak** `ShouldQueue` (sudah dikirim dari job, Task 2). `toMail()` memakai `->view('emails.password-reset-link', [...])`.

- [ ] **Step 1: Tulis test yang gagal** (`extends ApiTestCase`, `Carbon::setTestNow('2026-12-02 03:40:00')` UTC, `config(['app.frontend_url' => 'https://kosalla.test/'])`)
  - `test_reset_url_points_to_frontend_with_encoded_token_and_email`: user email `andi+test@viriya.co.id`, token `tok/123` → `resetUrl()` === `https://kosalla.test/reset-password?token=tok%2F123&email=andi%2Btest%40viriya.co.id`.
  - `test_mail_subject_and_body_are_indonesian_with_wib_expiry`: user `Hendra Gunawan` / `hendra@mitraagro.co.id`; `$mail = $n->toMail($user)`; `assertSame('Buat password baru akun Kosalla', $mail->subject)`; `$html = (string) $mail->render()` berisi `Hendra`, `hendra@mitraagro.co.id`, `Buat password baru`, `2 Des 2026, 11.40 WIB`, `hanya bisa dipakai sekali`, `Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah.`
  - `test_notification_is_not_queued_itself`: `assertNotInstanceOf(ShouldQueue::class, $n)`.
- [ ] **Step 2: Jalankan, pastikan gagal** — `artisan test --filter PasswordResetLinkNotificationTest` → FAIL (class tidak ada).
- [ ] **Step 3: Implementasi** notifikasi + view. Masa berlaku dihitung saat `toMail()`: `now()->addMinutes(config('auth.passwords.users.expire'))`. View: HTML sederhana dengan gaya inline, tombol tautan, alamat tautan lengkap sebagai teks cadangan, tanpa data organisasi/tiket.
- [ ] **Step 4: Jalankan, pastikan lolos.**
- [ ] **Step 5: Commit** — `feat(api): email tautan reset password`

### Task 2: Endpoint lupa password + job + batas per IP

**Files:**
- Create: `kosalla-api/app/Jobs/SendPasswordResetLink.php`
- Create: `kosalla-api/app/Http/Controllers/Api/PasswordResetController.php`
- Modify: `kosalla-api/app/Providers/AppServiceProvider.php` (`boot()`: daftarkan limiter)
- Modify: `kosalla-api/routes/api.php` (grup publik `Route::prefix('auth')`)
- Test: `kosalla-api/tests/Feature/Auth/ForgotPasswordTest.php`

**Interfaces:**
- Consumes: `PasswordResetLinkNotification` (Task 1).
- Produces:
  - `SendPasswordResetLink implements ShouldQueue` dengan `public function __construct(public string $email)` dan `handle(): void` yang memanggil `Password::broker()->sendResetLink(['email' => $this->email], fn (User $u, string $token) => $u->notify(new PasswordResetLinkNotification($token)))`. Status selain `RESET_LINK_SENT` diabaikan diam-diam.
  - `PasswordResetController::forgot(Request $request): JsonResponse` — validasi `email` `required|email`, `Log::info('password.forgot.requested', ['ip' => $request->ip(), 'email' => <disamarkan>])`, `SendPasswordResetLink::dispatch($email)`, balas 200 `{message}`. **Tidak** menyentuh tabel `users` di request.
  - Penyamaran email: 2 huruf pertama bagian lokal + `***@` + domain; bagian lokal ≤ 2 huruf → 1 huruf pertama + `***@` + domain (`he***@mitraagro.co.id`, `a***@x.id`).
  - Limiter `password-reset`: `Limit::perMinutes(15, 10)->by($request->ip())` dengan `->response()` JSON 429 `{message: <pesan batas IP>}`.
  - Rute: `Route::post('/forgot-password', [PasswordResetController::class, 'forgot'])->middleware('throttle:password-reset')`.

- [ ] **Step 1: Tulis test yang gagal** (`Queue::fake()` kecuali test job)
  - `test_registered_and_unregistered_emails_get_identical_response_and_both_dispatch_job`: dua POST (terdaftar / tidak) → keduanya 200, `message` persis pesan forgot-password, `Queue::assertPushed(SendPasswordResetLink::class, 2)`.
  - `test_email_is_trimmed_before_dispatch`: POST `"  hendra@mitraagro.co.id  "` → job ter-push dengan `$job->email === 'hendra@mitraagro.co.id'`.
  - `test_invalid_email_format_returns_422`: `email: 'bukan-email'` → 422, error `email`; job tidak ter-push.
  - `test_eleventh_request_from_same_ip_within_15_minutes_is_429`: 10× 200, ke-11 → 429, `message` cocok `/^Terlalu banyak permintaan dari jaringan ini\. Coba lagi dalam \d+ menit\.$/`; lalu `$this->travel(15)->minutes(); $this->travel(1)->seconds();` → 200 lagi.
  - `test_request_is_logged_with_ip_and_masked_email`: `Log::spy()`; POST `hendra@mitraagro.co.id` → `Log::shouldHaveReceived('info')->with('password.forgot.requested', ['ip' => '127.0.0.1', 'email' => 'he***@mitraagro.co.id'])`.
  - `test_job_sends_reset_link_to_registered_user`: `Notification::fake()`; `(new SendPasswordResetLink('hendra@mitraagro.co.id'))->handle()` → `Notification::assertSentTo($user, PasswordResetLinkNotification::class)`; tabel `password_reset_tokens` punya baris untuk email itu.
  - `test_job_does_nothing_for_unknown_email`: → `Notification::assertNothingSent()`, tidak ada baris token.
  - `test_job_sends_at_most_one_link_per_email_per_minute`: `handle()` dua kali berturut → `assertSentToTimes($user, PasswordResetLinkNotification::class, 1)`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi** job, controller, limiter, rute.
- [ ] **Step 4: Jalankan test ini + `AuthTest`, pastikan lolos** (login tidak boleh terkena limiter baru).
- [ ] **Step 5: Commit** — `feat(api): endpoint lupa password lewat antrean + batas per IP`

### Task 3: Endpoint reset password + email pemberitahuan

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/PasswordResetController.php` (tambah `reset`)
- Create: `kosalla-api/app/Notifications/PasswordChangedNotification.php`
- Create: `kosalla-api/resources/views/emails/password-changed.blade.php`
- Modify: `kosalla-api/routes/api.php`
- Test: `kosalla-api/tests/Feature/Auth/ResetPasswordTest.php`

**Interfaces:**
- Consumes: limiter `password-reset` (Task 2).
- Produces:
  - `PasswordResetController::reset(Request $request): JsonResponse` — validasi `email` `required|email`, `token` `required|string`, `password` (aturan Global Constraints, `confirmed`); lalu `Password::broker()->reset(...)`. Callback: `forceFill(['password' => Hash::make($password)])`, `setRememberToken(Str::random(60))`, `save()`, `$user->tokens()->delete()`, `$user->notify(new PasswordChangedNotification(now()))`. Sukses → 200 `{message: <pesan sukses>}`. Status lain apa pun → `ValidationException::withMessages(['token' => [<pesan tautan tidak berlaku>]])` (422, `message` = teks yang sama).
  - Rute: `Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:password-reset')`.
  - `new PasswordChangedNotification(CarbonInterface $changedAt)`, `via()` → `['mail']`, `implements ShouldQueue`, view `emails.password-changed`, subjek `Password akun Kosalla Anda baru saja diganti`.

- [ ] **Step 1: Tulis test yang gagal** (token dari `Password::broker()->createToken($user)`, password valid `Kasir#2026`)
  - `test_valid_token_changes_password_revokes_all_tokens_and_notifies`: user punya 2 token Sanctum; `Notification::fake()`; POST → 200 pesan sukses; `Hash::check('Kasir#2026', $user->fresh()->password)`; `$user->tokens()->count() === 0`; baris `password_reset_tokens` hilang; `Notification::assertSentTo($user, PasswordChangedNotification::class)`.
  - `test_token_cannot_be_used_twice`: POST sukses, POST kedua token sama → 422, `errors.token.0` = pesan tautan tidak berlaku.
  - `test_expired_token_is_rejected`: `$this->travel(61)->minutes()` → 422 pesan sama.
  - `test_older_token_dies_when_a_newer_link_is_requested`: token A, `travel(2)->minutes()`, token B → POST pakai A → 422.
  - `test_wrong_token_and_unknown_email_get_the_same_422`: keduanya 422 dengan `message` identik.
  - `test_weak_password_is_rejected_and_token_stays_valid`: `kasir2026` → 422 dengan error `password`; lalu POST `Kasir#2026` token sama → 200.
  - `test_space_counts_as_symbol`: `Kasir 2026` → 200.
  - `test_confirmation_must_match`: `password_confirmation` beda → 422 error `password`.
  - `test_reset_shares_the_ip_limit`: 10× POST token salah (422) → ke-11 429.
  - `test_password_changed_mail_shows_wib_time_and_admin_hint`: `Carbon::setTestNow('2026-12-02 04:40:00')`; `toMail($user)` subjek persis; render berisi `2 Des 2026, 11.40 WIB` dan `Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya.`; tidak berisi `reset-password`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan seluruh `tests/Feature/Auth`, pastikan lolos.**
- [ ] **Step 5: Commit** — `feat(api): reset password, cabut semua sesi, email pemberitahuan`

### Task 4: Captcha dipindah ke `src/lib` (perilaku login tetap)

**Files:**
- Create: `apps/client/src/lib/captcha.ts`
- Modify: `apps/client/src/app/(auth)/login/login-form.tsx` (pakai fungsi dari `captcha.ts`, hapus salinan lokal)
- Test: `apps/client/src/lib/captcha.test.ts`

**Interfaces:**
- Produces: `generateCaptchaCode(): string` (pindahan apa adanya dari `generateCode`), `renderCaptchaImage(text: string): string` (pindahan dari `generateImage`, mengembalikan data URL atau `""` kalau canvas tidak tersedia).

- [ ] **Step 1: Tulis test yang gagal**: 200× `generateCaptchaCode()` → panjang 6, ada `[0-9]`, `[a-z]`, `[A-Z]`, tidak pernah berisi `0`, `1`, `l`, `I`, `O`; `renderCaptchaImage('Ab3def')` di jsdom tidak melempar error dan mengembalikan string.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Pindahkan kode**, login-form memanggil fungsi baru. Tidak ada perubahan perilaku login.
- [ ] **Step 4: Jalankan `captcha.test.ts` + seluruh vitest + `tsc --noEmit`, pastikan lolos.**
- [ ] **Step 5: Commit** — `refactor(web): pindah captcha login ke lib/captcha`

### Task 5: Helper FE: aturan password + panggilan API

**Files:**
- Create: `apps/client/src/lib/password-rules.ts`
- Create: `apps/client/src/lib/password-reset.ts`
- Modify: `apps/client/src/lib/auth.ts` (tambahkan `export` pada `API_BASE`)
- Test: `apps/client/src/lib/password-rules.test.ts`, `apps/client/src/lib/password-reset.test.ts`

**Interfaces:**
- Produces:
  - `type PasswordCheckKey = "length" | "upper" | "lower" | "number" | "symbol" | "match"`; `type PasswordCheck = { key: PasswordCheckKey; label: string; ok: boolean }`.
  - `passwordChecks(password: string, confirmation: string): PasswordCheck[]` — urutan dan label persis: `Minimal 8 karakter`, `Ada huruf besar`, `Ada huruf kecil`, `Ada angka`, `Ada simbol`, `Kedua password sama`. Paritas dengan Laravel: panjang = jumlah karakter Unicode (`[...password].length`), besar `/\p{Lu}/u`, kecil `/\p{Ll}/u`, angka `/\p{N}/u`, simbol `/[\p{Z}\p{S}\p{P}]/u`; `match` hanya ok kalau tidak kosong dan sama.
  - `allPasswordChecksPass(checks: PasswordCheck[]): boolean`.
  - `requestPasswordReset(email: string): Promise<{ ok: boolean; message: string }>` — POST `${API_BASE}/auth/forgot-password`; 200 → `ok: true` + pesan server; 429/422 → `ok: false` + pesan server; lainnya/jaringan → `ok: false`, `Permintaan gagal. Coba lagi sebentar lagi.`
  - `type ResetResult = { status: "ok" | "invalid_link" | "weak_password" | "error"; message: string }`; `resetPassword(input: { email: string; token: string; password: string; passwordConfirmation: string }): Promise<ResetResult>` — body `{email, token, password, password_confirmation}`; 200 → `ok`; 422 dengan `errors.token` → `invalid_link` + pesan server; 422 dengan `errors.password` → `weak_password`, `Password belum memenuhi syarat.`; 429 → `error` + pesan server; lainnya → `error`, `Permintaan gagal. Coba lagi sebentar lagi.`

- [ ] **Step 1: Tulis test yang gagal** (pola `mockFetch` seperti `auth.test.ts`)
  - rules: `Kasir#2026`/sama → semua ok; `kasir2026` → `upper` dan `symbol` false; `Kasir 2026` → `symbol` true; `Ásír#2026` → `upper` dan `lower` true; `😀😀😀😀Aa1!` → `length` true (8 karakter); `""`/`""` → `match` false; `Kasir#2026`/`Kasir#2025` → `match` false; `allPasswordChecksPass` true hanya untuk kasus pertama.
  - api: masing-masing cabang status di atas, termasuk URL berakhiran `/auth/forgot-password` dan `/auth/reset-password`, method POST, dan body `password_confirmation`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan test ini + seluruh vitest + `tsc --noEmit`, pastikan lolos.**
- [ ] **Step 5: Commit** — `feat(web): helper aturan password dan API reset password`

### Task 6: Halaman Lupa password dan Buat password baru

**Files:**
- Create: `apps/client/src/app/(auth)/forgot-password/page.tsx`, `apps/client/src/app/(auth)/forgot-password/forgot-password-form.tsx`
- Create: `apps/client/src/app/(auth)/reset-password/page.tsx`, `apps/client/src/app/(auth)/reset-password/reset-password-form.tsx`
- Modify: `apps/client/src/middleware.ts` (`publicRoutes` tambah `"/forgot-password"`, `"/reset-password"`)
- Modify: `apps/client/src/app/(auth)/login/login-form.tsx` (tautan `Lupa password?` ke `/forgot-password` di baris label Password)
- Test: `apps/client/src/app/(auth)/forgot-password/forgot-password-form.test.tsx`, `apps/client/src/app/(auth)/reset-password/reset-password-form.test.tsx`

**Interfaces:**
- Consumes: `generateCaptchaCode`, `renderCaptchaImage` (Task 4); `passwordChecks`, `allPasswordChecksPass`, `requestPasswordReset`, `resetPassword` (Task 5).
- Produces: `export default function ForgotPasswordForm()`, `export default function ResetPasswordForm()`; `page.tsx` membungkus dengan `<Suspense>` seperti `login/page.tsx`. Tampilan mengikuti latar dan kartu halaman masuk.

Perilaku:
- Lupa password: kolom Email + Captcha + tombol `Kirim tautan reset` + tautan `Kembali ke halaman masuk`. Captcha salah → `Captcha salah, silakan coba lagi.`, captcha diganti, API tidak dipanggil. `ok` → form diganti pesan server + tautan ke `/login`. `ok: false` → pesan di atas tombol, form tetap.
- Buat password baru: `token`/`email` dari `useSearchParams`; salah satu kosong → langsung keadaan tidak berlaku. Dua kolom (`Password baru`, `Ulangi password`), checklist `passwordChecks` di bawahnya, tombol `Simpan password` nonaktif sampai `allPasswordChecksPass`. `ok` → pesan sukses + tombol `Ke halaman masuk` (`/login`). `invalid_link` → keadaan tidak berlaku: pesan server + tautan `Minta tautan baru` ke `/forgot-password`. `weak_password`/`error` → pesan di atas tombol, form tetap.

- [ ] **Step 1: Tulis test yang gagal** (`vi.mock("@/lib/captcha")` → kode `Ab3def`; `vi.mock("@/lib/password-reset")`; `vi.mock("next/navigation")` untuk `useSearchParams`)
  - forgot: captcha salah → `requestPasswordReset` tidak dipanggil, teks captcha salah tampil; captcha benar + email `" hendra@mitraagro.co.id "` → dipanggil dengan `hendra@mitraagro.co.id`, pesan server tampil, tautan `/login` ada; `ok: false` dengan pesan 429 → pesan tampil, form masih ada.
  - reset: tanpa `token` → teks `Tautan ini sudah tidak berlaku` dan tautan `/forgot-password`; tombol nonaktif untuk `kasir2026`, aktif untuk `Kasir#2026`/`Kasir#2026`; query `email=andi%2Btest%40viriya.co.id` → `resetPassword` dipanggil dengan `email: "andi+test@viriya.co.id"`; hasil `invalid_link` → keadaan tidak berlaku; hasil `ok` → pesan sukses dan tautan `/login`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi** halaman, middleware, tautan di login.
- [ ] **Step 4: Jalankan seluruh vitest + `tsc --noEmit`, pastikan lolos.**
- [ ] **Step 5: Commit** — `feat(web): halaman lupa password dan buat password baru`

### Penutup (setelah Task 6)

- [ ] Jalankan seluruh test API (`artisan test`) dan seluruh vitest; semua hijau, jumlah test bertambah dari baseline (API 311, WEB 151).
- [ ] Catat di ledger `.superpowers/sdd/progress.md` checkout utama. Branch tetap lokal; push/PR hanya atas perintah user.
