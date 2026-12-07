# Uji lokal gelombang 1

Branch lokal `uji/gelombang-1` (worktree `.worktrees/uji-gelombang-1`) = `origin/main` (54da985) + 8 branch fitur, digabung dengan `--no-ff` berurutan:
`feat/lupa-password` → `feat/email-baru` → `feat/captcha-klik` → `feat/catatan-internal` → `feat/saran-kb` → `feat/ringkasan-tiket` → `feat/persentase-upload` → `feat/export-pdf`.

Branch ini hanya untuk uji lokal. Jangan di-push dan jangan di-merge ke `main`.

Hasil cek setelah digabung: API 470 test lulus, WEB 313 test lulus, `tsc --noEmit` bersih.

## 0. Sekali saja sebelum mulai

1. **Docker DB jalan**: `docker start kosalla-test-pg` (Postgres 17, port 54329).
   `kosalla-api/.env` di worktree ini sudah diarahkan ke DB `kosalla_uji1_dev` di container itu (nilai asli diberi komentar `# asli:`).
   DB itu sudah di-migrate dan diisi data contoh. Database `kosalla` di Postgres lokal (5432) memang belum ada, jadi tidak dipakai.
2. **PHP perlu CA bundle supaya captcha bisa dicek ke Cloudflare.** PHP winget di mesin ini belum punya, sehingga panggilan HTTPS gagal (`captcha.failed ... unreachable: ConnectionException` di log) dan login selalu ditolak "Verifikasi captcha gagal".
   Tambahkan di `php.ini` (`C:\Users\Name\AppData\Local\Microsoft\WinGet\Packages\PHP.PHP.NTS.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe\php.ini`):
   ```ini
   curl.cainfo = "C:\Program Files\Git\usr\ssl\certs\ca-bundle.crt"
   openssl.cafile = "C:\Program Files\Git\usr\ssl\certs\ca-bundle.crt"
   ```
   Kalau tidak mau mengubah php.ini: kosongkan `TURNSTILE_SECRET_KEY=` di `kosalla-api/.env`. Kotak captcha tetap tampil, tetapi server tidak memeriksanya (no. 1 jadi tidak teruji penuh).
3. Yang sudah disiapkan (file lokal, tidak di-commit):
   - `kosalla-api/vendor` dan `kosalla-api/.env` (disalin dari worktree lupa-password), ditambah `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA` (kunci uji Cloudflare, selalu lolos). `MAIL_MAILER=log`, `QUEUE_CONNECTION=database`.
   - `apps/client/.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:8000`, `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA`.
   - `node_modules` (`pnpm install --frozen-lockfile`).

## 1. Menjalankan

Semua perintah dari `C:\dev\kosalla_source_windows_20260609_103111\kosalla_app\.worktrees\uji-gelombang-1`. `php` = PHP 8.4 winget.

API (`cd kosalla-api`), tiga terminal:

```bash
php artisan migrate            # sudah jalan; aman diulang
php artisan serve              # http://localhost:8000
php artisan queue:work         # WAJIB: semua email dan link lupa password lewat antrean database
php artisan schedule:work      # opsional: jadwal uploads:purge-pending (tiap jam)
```

`php artisan schedule:run` menjalankan jadwal sekali (seperti cron server). Untuk langsung membersihkan lampiran sementara: `php artisan uploads:purge-pending`.

WEB (dari root worktree):

```bash
pnpm -C apps/client dev        # http://localhost:3000
```

Email tidak dikirim keluar. Isinya (HTML) ditulis ke `kosalla-api/storage/logs/laravel.log` setelah `queue:work` memprosesnya. Cari baris `Subject:`.

Data contoh ulang dari nol (kalau perlu):

```bash
docker exec kosalla-test-pg dropdb -U postgres kosalla_uji1_dev
docker exec kosalla-test-pg createdb -U postgres kosalla_uji1_dev
PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" php artisan migrate --force
php artisan db:seed --class=UjiGelombang1Seeder --force
```

## 2. Akun uji (password semua `Uji12345!`)

| Email | Peran | Organisasi | Masuk ke |
|---|---|---|---|
| `admin@uji.test` | superadmin | Viriya (uji) | `/admin` (portal dialihkan ke admin) |
| `staf@uji.test` | viriyastaff, anggota aktif Tim Support Uji | Viriya (uji) | `/portal` |
| `customer@uji.test` | custstaff | PT Uji Gelombang (kontrak aktif, produk Oracle Database) | `/portal` |

Ada 3 artikel KB terbit untuk Oracle Database: "Koneksi database Oracle terputus setelah update", "Backup Oracle gagal karena disk penuh", "Reset password user database". Belum ada tiket. Buat lewat no. 3 dan 4 di bawah.
Seeder ada di `kosalla-api/database/seeders/UjiGelombang1Seeder.php` (hanya di branch uji ini).

## 3. Checklist per fitur (urutan uji; nomor di sini bukan nomor fitur di mockup)

### 1. Captcha klik (Cloudflare Turnstile) — `feat/captcha-klik`
1. Buka `/login`. Kotak "Saya bukan robot" Cloudflare muncul. Dengan kunci uji, kotaknya langsung centang sendiri.
2. Masuk sebagai `customer@uji.test`. Harus berhasil.
3. Salah password sekali lalu coba lagi. Captcha minta token baru (reset), dan percobaan kedua tetap bisa dikirim.
4. Cek bahwa server memeriksa captcha: `curl -X POST http://localhost:8000/api/auth/login -H "Accept: application/json" -H "Content-Type: application/json" -d '{"email":"customer@uji.test","password":"Uji12345!"}'` (tanpa `captcha_token`). Hasilnya 422 "Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi."
5. Halaman `/forgot-password` juga punya kotak captcha. `/reset-password` tidak.

### 2. Lupa password — `feat/lupa-password`
1. Di `/login` klik **Lupa password?** → `/forgot-password`. Isi `customer@uji.test` dan centang captcha, lalu **Kirim tautan reset**.
2. Pesan: "Jika email itu terdaftar, tautan untuk membuat password baru sudah kami kirim…". Ulangi dengan email yang tidak terdaftar. Pesannya harus persis sama.
3. Dengan `queue:work` berjalan, di `laravel.log` ada email "Buat password baru akun Kosalla" (desain baru, lihat no. 8). Salin tautan `http://localhost:3000/reset-password?token=…&email=…`.
4. Buka tautan. Daftar syarat (8 karakter, huruf besar, huruf kecil, angka, simbol, kedua kolom sama) tercentang saat mengetik. Tombol simpan baru aktif kalau semua terpenuhi.
5. Simpan. Pesan "Password sudah diganti…". Email "Password akun Kosalla Anda baru saja diganti" muncul di log. Sesi lama customer keluar (token dihapus).
6. Buka tautan yang sama lagi. Hasilnya "Tautan ini sudah tidak berlaku. Minta tautan baru."
7. Masuk dengan password baru. Setelah selesai, kembalikan ke `Uji12345!` lewat alur yang sama atau seeder.

### 3. Saran artikel KB (customer) — `feat/saran-kb`
1. Masuk `customer@uji.test` → **tiket baru** (`/portal/tickets/new`).
2. Ketik Subject `Koneksi oracle terputus`. Di bawahnya muncul sampai 3 saran, dengan kata kunci ditandai. "Koneksi database Oracle terputus setelah update" ada paling atas.
3. **Baca artikel** membuka `/portal/tutorial/<slug>` di tab baru, dan isian form tidak hilang.
4. **Masalah saya selesai** mengganti form dengan "Senang masalahnya sudah selesai. Tiket tidak dibuat." Kembali ke form: isian masih ada.
5. **Tetap buat tiket** menyembunyikan saran sampai Subject diubah.
6. Subject berisi kata umum saja (mis. `tolong saya`) tidak menampilkan saran.

### 4. Persentase upload — `feat/persentase-upload`
Pakai file berukuran beberapa MB supaya persentasenya terlihat. Di DevTools → Network, pilih "Slow 4G" supaya lebih jelas.
1. Di form tiket baru, **Lampirkan file…** dan pilih 2–3 file. Satu file diunggah sekali jalan: "Mengunggah 42% · … · sisa sekitar …", bilah progres, tombol **Batalkan**. File lain "Menunggu giliran".
2. Selama ada file yang belum selesai, **Submit Ticket** dan **Simpan Draft** nonaktif ("Menunggu lampiran…").
3. File lebih dari 10 MB atau jenis yang tidak diizinkan (mis. `.exe`) langsung ditolak di browser dengan pesan merah. File ke-6 ditolak (maks 5).
4. **Batalkan** saat mengunggah: file hilang dari daftar. Matikan jaringan (DevTools "Offline") di tengah upload: "Koneksi terputus di N%." lalu **Coba lagi** mengulang hanya file itu.
5. Submit. Tiket tersimpan dengan semua lampiran (lihat di detail tiket).
6. Hal yang sama di balasan tiket (`/portal/tickets/<id>`): lampirkan lalu Kirim.
7. Pilih file lalu tinggalkan halaman tanpa mengirim. Browser mengirim `DELETE /api/uploads/<id>`. Sisa lampiran sementara lebih dari 24 jam dibersihkan `uploads:purge-pending`.

### 5. Ringkasan tiket (kartu fakta) — `feat/ringkasan-tiket`
1. Buka detail tiket yang dibuat di atas, sebagai `staf@uji.test` dan sebagai `customer@uji.test`.
2. Di bawah header ada kartu 8 sel: Status, Menunggu, Respons pertama, Dibuat, Ditutup, Percakapan, Lampiran, Pesan terakhir. 4 kolom di desktop, 2 kolom di HP.
3. Staf membalas. Tanpa memuat ulang halaman, "Respons pertama", "Menunggu" (Balasan customer / di customer: Balasan Anda), "Percakapan", dan "Pesan terakhir" ikut berubah.
4. Staf menulis catatan internal (no. 6). Staf melihat "N pesan · M catatan internal". Customer tidak melihat jumlah, waktu, atau isi catatan internal di sel mana pun.
5. Tutup tiket (staf). Status menjadi "Closed · ditangani …", "Ditutup" berisi waktu dan nama penutup, "Menunggu" menjadi "–".

### 6. Catatan internal — `feat/catatan-internal`
1. Masuk `staf@uji.test` → detail tiket. Kartu percakapan punya dua tab: **Percakapan dengan customer** dan **Catatan internal (N)**.
2. Di tab Catatan internal (kuning, dengan keterangan "Hanya terlihat oleh staf Viriya…"), tulis lalu kirim. Pesan muncul hanya di tab itu.
3. Masuk `customer@uji.test` → tiket yang sama. Tidak ada tab, dan catatan internal tidak terlihat.
4. Di log: email catatan internal hanya ke staf ("Catatan internal Anda tersimpan" ke pengirim), dan tidak ada yang ke `customer@uji.test`.
5. Lampiran di catatan internal (no. 4) juga tidak terlihat oleh customer.

### 7. Export PDF — `feat/export-pdf`
1. `staf@uji.test` → detail tiket: kotak **Sertakan catatan internal** dan tombol **Unduh PDF** ("Menyiapkan…" selama proses).
   - Tanpa centang: file `<nomor tiket>.pdf`, tanpa catatan internal.
   - Dicentang: muncul peringatan "PDF diberi tanda INTERNAL…". File `<nomor tiket>-internal.pdf` dengan tanda INTERNAL di setiap halaman dan label "Catatan internal".
2. `staf@uji.test` → daftar tiket (`/portal/tickets`) → **Unduh PDF** → dialog **Report tiket (PDF)**: pilih Organisasi PT Uji Gelombang, rentang, status, lalu unduh `report-tiket-pt-uji-gelombang-….pdf`. Tanggal Dari setelah Sampai membuat tombol mati.
3. `admin@uji.test` → Dashboard `/admin`: tombol **Export PDF** di sebelah **Export Excel**, memakai filter Dari/Sampai/Status yang sama.
4. `customer@uji.test` tidak melihat tombol PDF. URL langsung `GET /api/tickets/<id>/pdf` dengan token customer menghasilkan 403.
5. Tidak ada kata atau angka SLA di kedua PDF.

### 8. Tampilan email baru (desain B) — `feat/email-baru`
Semua email ada di `laravel.log` setelah `queue:work`. Untuk melihat tampilannya, salin HTML satu email ke file `.html` lalu buka di browser.
1. Tiket baru (customer membuat tiket): `[TCK-…] Tiket baru: <subjek>` ke staf tim dan customer. Kop hijau "KOSALLA" dengan nomor tiket, pita "TIKET BARU", data dua kolom, dan tombol "Buka tiket".
2. Balasan staf: `Balasan dari Staf Uji: …` ke customer, dan `Balasan Anda terkirim: …` ke staf.
3. Catatan internal: `Catatan internal Anda tersimpan: …` dengan pita kuning, hanya ke staf.
4. Tutup tiket: `Tiket ditutup: …` dengan pesan non-internal terakhir dan lama penanganan. Catatan internal tidak muncul.
5. Lupa password dan password diganti: pita "AKUN KOSALLA" dan kaki "Email otomatis dari Kosalla, jangan dibalas."
6. Penerima tiap email sama dengan sebelum fitur ini (dikunci test karakterisasi `NotificationDeliveryCharacterisationTest`).

## 4. Menjalankan test sendiri

- WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run` dan `npx tsc --noEmit`.
- API: `phpunit.xml` memakai DB `kosalla_test` (container yang sama, harus sudah di-migrate).
  **Penting:** karena `.env` berisi `TURNSTILE_SECRET_KEY`, 7 test login/lupa password gagal kalau test dijalankan biasa. Jalankan dengan secret dikosongkan: `TURNSTILE_SECRET_KEY= php artisan test`.
