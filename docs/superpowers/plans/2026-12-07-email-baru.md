# Tampilan Email Baru Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua email Kosalla (4 notifikasi tiket + 2 email lupa password) memakai desain B "Kop warna", catatan internal punya tampilan sendiri, tanpa mengubah siapa menerima apa dan kapan.

**Architecture:** Kerangka email = komponen Blade anonim (`resources/views/components/email/{layout,message,data,button}.blade.php`) dengan tabel + gaya inline. Format teks (tanggal WIB, durasi, inisial, label, cuplikan, alasan menerima) di `App\Support\EmailFormat`. Kelas notifikasi hanya menyusun subjek + data view; controller dan `NotificationRecipientService` tidak disentuh.

**Tech Stack:** Laravel 12 (PHP 8.4, PHPUnit, Postgres test DB), Blade.

**Spec:** `docs/superpowers/specs/2026-12-07-email-baru-design.md`

## Global Constraints

- Branch lokal `feat/email-baru` di `.worktrees/email-baru` (dari `feat/lupa-password`). **Jangan push, jangan PR, jangan merge.** Commit dengan identitas git user; tanpa `Co-Authored-By`, tanpa nama Claude/Anthropic, tanpa "Generated with", tanpa emoji.
- **Jangan ubah** file di `app/Http/Controllers`, `app/Services`, `routes`, migration. Kalau sebuah test karakterisasi gagal setelah perubahan, perubahan yang salah — bukan test-nya.
- Semua teks di email berbahasa Indonesia persis seperti tabel di SPEC.
- Email: tabel `role="presentation"` + gaya inline. Dilarang `<style>`, `<link>`, `<img>`, `class=`.
- Waktu: `Asia/Jakarta`, locale `id`, `j M Y, H.i` + ` WIB`.
- Perintah test API:
  ```bash
  cd kosalla-api
  PHP=/c/Users/Name/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.NTS.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe
  export DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test
  "$PHP" artisan test --filter <NamaTest>
  ```
  DB test dipakai bersama: jangan `migrate:fresh/refresh/wipe`.

## Review Focus

1. Penerima tiap email persis sama dengan sebelum perubahan → Task 1 (karakterisasi) harus hijau di awal dan akhir.
2. Isi catatan internal tidak pernah masuk email yang bisa diterima customer (terutama "pesan terakhir" di email tiket ditutup) → Task 5.
3. Konfirmasi ke staf pengirim tetap terkirim dan tetap dibedakan → Task 4.
4. Escape: subjek tiket / nama / catatan transfer dengan `<script>` tidak tampil mentah → Task 3 & 6.

---

### Task 1: Test karakterisasi pengiriman (tanpa ubah kode)

**Files:**
- Test: `kosalla-api/tests/Feature/Notification/NotificationDeliveryCharacterisationTest.php`

- [ ] **Step 1: Tulis test** (`extends ApiTestCase`, `Notification::fake()`, `Cache::flush()`). Satu org dengan satu tim aktif ter-attach berisi 1 viriyastaff aktif; org punya 2 custstaff (salah satunya pelapor); ada PIC viriyastaff di luar tim. Tiap test pakai `Notification::assertSentTo` / `assertNotSentTo` dan `Notification::assertCount(n)`:
  - `test_admin_ticket_create_recipients` (POST `/api/admin/tickets` sebagai superadmin org itu): tim + semua user org + pembuat.
  - `test_portal_ticket_create_recipients` (POST `/api/portal/tickets`, kontrak aktif, custstaff): tim + user org (termasuk pembuat).
  - `test_public_reply_from_customer_recipients`: tim + user org lain + PIC; pengirim tidak.
  - `test_public_reply_from_staff_recipients`: tim + user org + pelapor + PIC + **pengirim** (konfirmasi).
  - `test_internal_note_recipients`: hanya role 1/2 (tim + PIC + pengirim); custstaff org dan PIC custstaff **tidak**.
  - `test_close_recipients`: tim + user org + pembuat + PIC.
  - `test_transfer_recipients`: anggota aktif tim tujuan (termasuk custstaff se-org anggota tim), bukan anggota nonaktif, bukan user org lain.
  - `test_forgot_password_sends_only_to_owner` (job langsung `SendPasswordResetLink::dispatchSync`): hanya pemilik email.
- [ ] **Step 2: Jalankan** → harus **HIJAU** di kode lama (karakterisasi, bukan TDD merah). Kalau merah, test-nya yang salah membaca perilaku lama: perbaiki test.
- [ ] **Step 3: Commit** — `test(api): kunci penerima semua email sebelum ganti tampilan`

### Task 2: Helper format email

**Files:**
- Create: `kosalla-api/app/Support/EmailFormat.php`
- Test: `kosalla-api/tests/Unit/Support/EmailFormatTest.php` (PHPUnit `Tests\TestCase`)

**Interfaces (static):** `dateTime(?CarbonInterface): ?string`, `date(?CarbonInterface): ?string`, `duration(CarbonInterface $from, CarbonInterface $to): string`, `initials(?string): string`, `statusLabel(?string): ?string`, `priorityLabel(?string): ?string`, `snippet(?string $html, int $max = 140): string`, `senderOrigin(?User $user, ?string $fallbackOrg): string`, `ticketReason(object $notifiable, Ticket $ticket): string`.

- [ ] **Step 1: Tulis test gagal**: `2026-11-21 02:14:03` UTC → `21 Nov 2026, 09.14 WIB`; tanggal `24 Nov 2026`; null → null; durasi `4 hari 6 jam`, `4 hari`, `3 jam 5 menit`, `3 jam`, `12 menit`, `0 menit`; inisial `Andi Pratama`→`AP`, `budi`→`B`, `''`→`?`; label status/prioritas sesuai SPEC; snippet buang tag, rapikan spasi, potong + `…`; asal pengirim; alasan menerima urutan PIC > pelapor > staf > pengguna org.
- [ ] **Step 2: Jalankan → FAIL** (kelas tidak ada).
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan → PASS.**
- [ ] **Step 5: Commit** — `feat(api): helper format teks email (tanggal WIB, durasi, label)`

### Task 3: Kerangka desain B + email tiket baru

**Files:**
- Create: `kosalla-api/resources/views/components/email/layout.blade.php` (props: `preheader`, `ticketNumber`, `ribbon`, `internal` (bool), `internalNote`, `title`, `reason`; slot utama = pembuka+isi)
- Create: `.../components/email/message.blade.php` (props `name`, `meta`, `internal`; slot = isi)
- Create: `.../components/email/data.blade.php` (prop `rows`: array `[label => nilai]`, nilai `null`/`''` dibuang; nilai `['pill' => 'Open', 'tone' => 'open']` jadi pil; kunci khusus `mono`)
- Create: `.../components/email/button.blade.php` (props `label`, `url`)
- Modify: `kosalla-api/app/Notifications/TicketCreatedNotification.php`, `resources/views/emails/ticket-created.blade.php`
- Test: `kosalla-api/tests/Feature/Notification/TicketCreatedMailTest.php`

- [ ] **Step 1: Test gagal**: subjek `[NO] Tiket baru: S`; HTML memuat `KOSALLA`, nomor tiket, `Tiket baru`, nama pembuat + org, deskripsi, label `Prioritas`/`Tinggi`, URL tiket di `href`, `Tombol tidak bisa diklik?`, alasan, kaki "Membalas email ini tidak masuk ke tiket"; kolom kosong (`Perkiraan selesai`) tidak muncul; subjek `<b>x</b>` tampil ter-escape; tidak ada `<style`, `<img`, `View Ticket`, `Basic Information`.
- [ ] **Step 2: FAIL.** **Step 3: Implementasi.** **Step 4: PASS** + Task 1 tetap hijau.
- [ ] **Step 5: Commit** — `feat(api): kerangka email desain B dan email tiket baru`

### Task 4: Email balasan, catatan internal, konfirmasi

**Files:**
- Modify: `kosalla-api/app/Notifications/TicketChatNotification.php`, `resources/views/emails/ticket-chat.blade.php`
- Test: `kosalla-api/tests/Feature/Notification/TicketChatMailTest.php`

- [ ] **Step 1: Test gagal** (empat varian: balasan, catatan internal, konfirmasi balasan, konfirmasi catatan internal):
  - Balasan: subjek `[NO] Balasan dari Nama: S`; pita `Balasan baru`; inisial; asal `Viriya` (pengirim staf) / nama org (pengirim customer); tombol `Balas di Kosalla`; data Status + PIC; **tidak** memuat `Catatan internal`.
  - Catatan internal: subjek `[NO] Catatan internal dari Nama: S`; memuat `Catatan internal`, `Customer tidak menerima email ini`, warna `#fffbeb`; tidak memuat `Balas di Kosalla`.
  - Konfirmasi (penerima = penulis): subjek `[NO] Balasan Anda terkirim: S` / `[NO] Catatan internal Anda tersimpan: S`; alasan konfirmasi.
- [ ] **Step 2: FAIL. Step 3: Implementasi. Step 4: PASS** + Task 1 hijau.
- [ ] **Step 5: Commit** — `feat(api): email balasan dan catatan internal desain B`

### Task 5: Email tiket ditutup

**Files:**
- Modify: `kosalla-api/app/Notifications/TicketClosedNotification.php`, `resources/views/emails/ticket-closed.blade.php`
- Test: `kosalla-api/tests/Feature/Notification/TicketClosedMailTest.php`

- [ ] **Step 1: Test gagal**: subjek `[NO] Tiket ditutup: S`; pembuka dengan nama penutup + waktu `closed_at`; tanpa nama penutup → tanpa "oleh"; `Lama penanganan` `4 hari 6 jam`; "Pesan terakhir dari" = komentar **publik** terakhir, walau ada catatan internal yang lebih baru (isi catatan tidak muncul); tanpa komentar publik → kotak pesan tidak ada; `Masalahnya muncul lagi?`; tombol `Lihat tiket`.
- [ ] **Step 2–4.** **Step 5: Commit** — `feat(api): email tiket ditutup desain B dengan pesan terakhir dan lama penanganan`

### Task 6: Email tiket ditransfer

**Files:**
- Modify: `kosalla-api/app/Notifications/TicketTransferredNotification.php` (tambah argumen opsional terakhir `?CarbonInterface $transferredAt = null`, default `now()` — pemanggil di controller tidak berubah), `resources/views/emails/ticket-transferred.blade.php`
- Test: `kosalla-api/tests/Feature/Notification/TicketTransferredMailTest.php`

- [ ] **Step 1: Test gagal**: subjek `[NO] Dipindah ke Tim B: S`; pita `Tiket dipindah ke tim Anda`; pembuka dari/ke tim; kotak `Alasan` berisi catatan ter-escape; alasan menerima `anggota Tim B`; tidak memuat `Customer tidak menerima`.
- [ ] **Step 2–4.** **Step 5: Commit** — `feat(api): email tiket ditransfer desain B`

### Task 7: Email lupa password + password diganti

**Files:**
- Modify: `resources/views/emails/password-reset-link.blade.php`, `resources/views/emails/password-changed.blade.php`, `app/Notifications/PasswordChangedNotification.php` (tambah `loginUrl`)
- Test: tambah ke `tests/Feature/Auth/PasswordResetLinkNotificationTest.php` dan test baru `tests/Feature/Auth/PasswordChangedNotificationTest.php`

- [ ] **Step 1: Test gagal**: keduanya memuat `KOSALLA`, pita `Akun Kosalla`, `Ticketing &amp; KMS` di kop, alasan khusus akun; reset: tombol ke URL reset, tidak memuat nomor tiket/organisasi; diganti: tombol `Masuk ke Kosalla` ke `FRONTEND_URL/login`, tidak memuat `reset-password`. Subjek tetap. Test lama tetap hijau.
- [ ] **Step 2–4.** **Step 5: Commit** — `feat(api): email lupa password pakai desain B`

### Task 8: Pemeriksaan akhir

- [ ] Seluruh suite API hijau.
- [ ] Render semua varian ke HTML di scratchpad + screenshot Chrome headless (desktop 680px dan HP 375px), bandingkan dengan prototipe B.
- [ ] Review diff terhadap SPEC (penerima tak berubah, tak ada kebocoran internal, teks sesuai tabel).
