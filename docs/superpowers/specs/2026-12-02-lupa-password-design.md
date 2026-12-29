# Lupa password (fitur 14, fase 2) — desain

Status: disetujui lewat brainstorming 2026-12-02. Fitur sudah ACC 13 Nov 2026.
Mockup acuan: mockup gabungan fase 2, fitur 14 (`docs/kosalla-fase-2/prototipe/0-mockup-gabungan-fase-2.html` di checkout utama).

## Kenapa

Kosalla belum punya lupa password sama sekali. Auth hanya `login`, `logout`, `me`, `change-password`. User yang lupa password harus menghubungi Admin Viriya, lalu Admin mengisi password baru di halaman Users. Fitur ini membuat user bisa masuk lagi sendiri, tanpa melemahkan keamanan akun.

## Tujuan

- User (semua peran: superadmin, viriyastaff, custstaff) bisa membuat password baru sendiri lewat tautan di email.
- Penyerang tidak bisa memakai fitur ini untuk menebak email mana yang terdaftar, membanjiri kotak masuk orang, atau mengambil alih akun.
- Pemilik akun tahu kalau password-nya diganti.

## Bukan tujuan

- Captcha yang dicek di server, batas percobaan login, atau pengamanan login lain (ditolak user 25 Nov 2026).
- Desain email baru (fitur 17, masih kandidat). Email di fitur ini sederhana dulu dan nanti diganti.
- Mengubah alur Admin mengatur password di halaman Users. Tetap ada dan tidak berubah.
- Status akun aktif/nonaktif (fitur 5, belum ada).

## Gagal kalau (anti-goal)

- Respons, pesan, atau waktu respons berbeda antara email terdaftar dan tidak terdaftar.
- Tautan bisa dipakai dua kali, atau masih jalan setelah 60 menit.
- Password hasil reset boleh lebih lemah dari aturan password yang berlaku sekarang.
- Sesi lama (token Sanctum) tetap hidup setelah password diganti.

## Kondisi kode sekarang (fakta, dicek 2026-12-02)

- `kosalla-api/routes/api.php`: grup publik `Route::prefix('auth')` hanya berisi `POST /auth/login`. Rute lain di bawah `auth:sanctum`.
- `kosalla-api/config/auth.php` → `passwords.users`: tabel `password_reset_tokens`, `expire` 60, `throttle` 60 (detik). Tabelnya sudah ada di migration bawaan `0001_01_01_000000_create_users_table.php`.
- `App\Models\User` extends `Illuminate\Foundation\Auth\User` (sudah punya `CanResetPassword` dan `Notifiable`).
- Aturan password yang berlaku di tiga tempat (`AuthController::changePassword`, `StoreUserRequest`, `UpdateUserRequest`): `Password::min(8)->mixedCase()->numbers()->symbols()`.
- `AuthController::changePassword` menghapus semua token (`$user->tokens()->delete()`) setelah ganti password.
- `AuthController::login` mencari user dengan `User::where('email', $request->email)` (pencocokan persis).
- Notifikasi email lain memakai `Notification` + `ShouldQueue`, antrean `QUEUE_CONNECTION=database`, worker lewat cron di cPanel. URL frontend dari `config('app.frontend_url')` (env `FRONTEND_URL`).
- Zona waktu aplikasi `UTC` (`config/app.php`).
- FE: halaman masuk `apps/client/src/app/(auth)/login/login-form.tsx`. Captcha dibuat dan dicek di browser saja (`regenCaptcha`, canvas). Helper API `apps/client/src/lib/auth.ts` (`login()` memanggil `${API_BASE}/auth/login`).
- FE: `apps/client/src/middleware.ts` punya `publicRoutes = ["/", "/login", "/register", "/unauthorized"]`. Rute baru harus ditambahkan ke sini supaya bisa dibuka tanpa login.
- Test API: `kosalla-api/tests/Feature/Auth/AuthTest.php` (PHPUnit, `ApiTestCase`, DatabaseTransactions, DB Postgres test di Docker). Test WEB: Vitest (`apps/client`).

## Alur yang disepakati

1. Di halaman masuk ada tautan **"Lupa password?"** di dekat kolom password → halaman **Lupa password** (`/forgot-password`).
2. User mengisi **email** dan **captcha** (captcha browser yang sama dengan login), lalu klik **Kirim tautan reset**.
3. Apa pun hasilnya (terdaftar, tidak terdaftar, atau terkena batas per email), layar menampilkan pesan yang sama: *"Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim. Tautan berlaku 60 menit dan hanya bisa dipakai sekali."* Ada tautan kembali ke halaman masuk.
4. Email berisi tombol/tautan ke `FRONTEND_URL/reset-password?token=…&email=…`.
5. Halaman **Buat password baru** (`/reset-password`): kolom password baru dan ulangi password. Syarat tampil sebagai daftar centang yang berubah saat mengetik: minimal 8 karakter, huruf besar, huruf kecil, angka, simbol, dan kedua kolom sama. Tombol simpan aktif kalau semua terpenuhi.
6. Setelah disimpan: password diganti, **semua token Sanctum user dihapus** (semua perangkat keluar), token reset dihapus, email pemberitahuan dikirim. Layar menampilkan *"Password sudah diganti. Silakan masuk dengan password baru."* dengan tombol ke halaman masuk. Tidak masuk otomatis.
7. Tautan kedaluwarsa, sudah dipakai, atau tidak cocok → pesan *"Tautan ini sudah tidak berlaku. Minta tautan baru."* dengan tautan ke halaman Lupa password.

## API

Dua rute publik baru di grup `Route::prefix('auth')` yang tanpa `auth:sanctum`:

### `POST /auth/forgot-password`

- Body: `{ email }`. Validasi: wajib, format email. Email di-trim; dicocokkan persis seperti login.
- Selalu `200` dengan `{ message: "<pesan langkah 3>" }` untuk email terdaftar, tidak terdaftar, maupun terkena batas 1 per menit per email. Error validasi format tetap `422`.
- Endpoint hanya memvalidasi format email dan batas per IP, lalu **mengantrekan satu job** (misalnya `SendPasswordResetLink`). Semua yang bergantung pada terdaftar atau tidaknya email dikerjakan di job itu: mencari user, cek batas 1 per menit per email, membuat token (hash bcrypt + tulis `password_reset_tokens`), dan mengirim email. Dengan begitu respons HTTP untuk email terdaftar dan tidak terdaftar menjalankan kode yang persis sama. *(Keputusan Claude setelah builder check: `Password::sendResetLink()` membuat token secara sinkron dengan bcrypt, jadi hanya mengantrekan email tidak cukup menyamakan waktu respons.)*
- **Batas per IP: 10 permintaan per 15 menit** (rate limiter bernama, misalnya `forgot-password`). Kalau terlewati: `429` dengan `{ message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam N menit." }` (N dibulatkan ke atas dari sisa waktu). Batas IP berlaku sama untuk email terdaftar maupun tidak, jadi tidak membocorkan apa pun.
- Batas per email: **1 per menit**, dari `throttle` 60 bawaan broker. Kena batas ini tetap `200` dengan pesan yang sama (tidak membocorkan).
- **IP di produksi (dicek 2026-12-02):** `api.kosalla.viriyadb.com` mengarah langsung ke 202.155.132.53 (hosting DomaiNesia), bukan Cloudflare: tidak ada header `cf-ray`, header `Server: DomaiNesia`. Jadi `trustProxies` **tidak** ditambahkan (mempercayai header IP tanpa proxy yang jelas justru bisa dipalsukan). Karena hosting bisa saja memakai proxy internal, setiap permintaan lupa password dicatat ke log Laravel dengan IP yang dilihat aplikasi dan email yang disamarkan (misalnya `he***@mitraagro.co.id`). Setelah deploy, cek sekali di log bahwa IP-nya IP user, bukan IP server hosting. Kalau ternyata IP hosting, tambahkan `trustProxies` untuk IP proxy itu (tugas susulan, bukan bagian rilis ini).

### `POST /auth/reset-password`

- Body: `{ email, token, password, password_confirmation }`.
- Validasi password: aturan yang sama dengan yang berlaku (`Password::min(8)->mixedCase()->numbers()->symbols()`, `confirmed`), pesan berbahasa Indonesia.
- Lewat `Password::reset()` broker: token harus cocok, belum kedaluwarsa (60 menit), dan sekali pakai.
- Sukses: password di-hash dan disimpan, `remember_token` diganti, **semua token Sanctum user dihapus**, email pemberitahuan dikirim (antrean). `200` dengan pesan sukses.
- Token tidak cocok, kedaluwarsa, atau user tidak ada: `422` dengan satu pesan yang sama *"Tautan ini sudah tidak berlaku. Minta tautan baru."* (tidak membedakan alasannya).
- Rute ini juga diberi batas per IP (pakai limiter yang sama atau terpisah dengan angka sama) supaya token tidak bisa ditebak beruntun.

## Email

Keduanya email sederhana berbahasa Indonesia penuh, nama pengirim "Kosalla" dari `.env`, dikirim lewat antrean. Tampilan nanti diganti ke desain B kalau fitur 17 di-ACC, jadi isinya dibuat sebagai template Blade sendiri (bukan `MailMessage` bawaan berbahasa Inggris).

1. **Tautan reset.** Judul: *"Buat password baru akun Kosalla"*. Isi: sapaan dengan nama, kalimat "kami menerima permintaan membuat password baru untuk akun <email>", tombol **Buat password baru**, alamat tautan lengkap sebagai cadangan, masa berlaku *"berlaku 60 menit, sampai <tanggal jam> WIB, dan hanya bisa dipakai sekali"*, dan *"Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah."* Tidak menyebut organisasi atau data tiket.
2. **Pemberitahuan password diganti** (keputusan user di brainstorming). Judul: *"Password akun Kosalla Anda baru saja diganti"*. Isi: waktu kejadian dalam WIB, *"Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya."* Tanpa tautan reset. Dikirim hanya setelah reset lewat fitur ini.

Waktu ditampilkan dalam WIB (`Asia/Jakarta`) dengan format seperti `2 Des 2026, 11.40 WIB`, walaupun aplikasi berjalan di UTC.

## Halaman FE

- `/forgot-password` dan `/reset-password` masuk `publicRoutes` di `middleware.ts`.
- Tampilan mengikuti halaman masuk yang ada (latar dan kartu yang sama), berbahasa Indonesia.
- Captcha hanya di `/forgot-password`. Captcha salah → pesan "Captcha salah, silakan coba lagi." dan captcha diganti, permintaan tidak dikirim.
- Error `429` ditampilkan apa adanya dari pesan server. Error jaringan/500 → pesan umum "Permintaan gagal. Coba lagi sebentar lagi."
- `/reset-password` tanpa `token` atau `email` di URL → langsung tampilkan keadaan "tautan tidak berlaku".

## Diputuskan di brainstorming

- Aturan password ikut aturan yang sudah ada (8, huruf besar dan kecil, angka, simbol), bukan versi mockup yang lebih longgar.
- Batas per IP 10 per 15 menit (5 dinilai terlalu mepet untuk kantor yang berbagi satu IP).
- Captcha browser tetap dipasang sebagai penghalang ringan; keamanan sebenarnya dari batas di server.
- Kirim email pemberitahuan setelah password diganti.
- Desain email ditunda; pakai email sederhana dulu.
- Berlaku untuk semua peran.

## Diserahkan ke builder

- Nama kelas, struktur controller (di `AuthController` atau controller baru), dan nama rate limiter.
- Cara membuat komponen captcha bisa dipakai ulang di dua halaman (ekstrak dari `login-form.tsx` atau salin), asal perilaku login tidak berubah.
- Bentuk komponen daftar syarat password di FE.
- Pembagian test, asal semua perilaku di atas punya test API (PHPUnit) dan logika FE yang bisa diuji punya test Vitest.
