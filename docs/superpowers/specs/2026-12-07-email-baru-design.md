# Tampilan email baru (fitur 7 gelombang 1, fase 2) — desain

Status: keputusan dikunci user 2026-12-07 (lewat brief). Kandidat sejak 2 Des 2026 (mockup v24, desain B dipilih).
Prototipe acuan (checkout utama):
- `docs/kosalla-fase-2/prototipe/11-desain-email.html` → varian **B "Kop warna"** (fungsi `shell()`, `rowsT()`, `quote()`, `button()` saat `V === 'b'`).
- `docs/kosalla-fase-2/prototipe/12-mockup-gelombang-1.html` → layar "7 Tampilan email baru" (FEATURES `id: 'f23'`).

Branch: `feat/email-baru` dibuat dari `feat/lupa-password`, supaya dua email lupa password ikut tampilan baru.

## Kenapa

Email notifikasi sekarang tanpa kop atau logo, bahasa campur Indonesia–Inggris, status dan tanggal tampil mentah (`open`, `2026-11-24 00:00:00`), kolom kosong tetap muncul, email tiket ditutup dan ditransfer tanpa gaya sama sekali, dan catatan internal memakai email yang sama persis dengan balasan biasa (tanpa tanda internal).

## Tujuan

- Semua email memakai satu tampilan desain B: kop hijau tua dengan nomor tiket, pita jenis email, pengirim dengan inisial, data dua kolom, tombol selebar kartu, kaki "kenapa Anda menerima email ini".
- Catatan internal jelas beda: pita kuning "Catatan internal", kotak pesan kuning, judul email diawali jenisnya.
- Bahasa Indonesia penuh, label status/prioritas, tanggal `21 Nov 2026, 09.14 WIB`, kolom kosong disembunyikan.
- Aman di Gmail/Outlook: tabel + gaya inline, tanpa CSS eksternal, tanpa `<style>`, tanpa gambar.

## Bukan tujuan / Gagal kalau (anti-goal)

- **Pengiriman berubah.** Penerima dan pemicu SETIAP email harus sama persis dengan sekarang: konfirmasi ke staf yang membalas tetap ada; semua user organisasi tetap menerima yang mereka terima sekarang; tidak ada pemecahan atau penggabungan email. Controller dan `NotificationRecipientService` **tidak disentuh**.
- Isi catatan internal (atau penanda/jumlahnya) muncul di email yang bisa diterima customer. Email "tiket ditutup" ke customer hanya boleh memuat pesan **non-internal**.
- Logo berupa gambar (diputuskan: logo teks "KOSALLA" dulu — butir terbuka di prototipe, *(keputusan Claude)* sesuai brief).
- Mengubah `TicketCommentNotification` / `ticket-comment.blade.php` (tidak dipakai di mana pun; dibiarkan apa adanya).

## Kondisi kode sekarang (fakta, dicek 2026-12-07 di `feat/lupa-password` d2d0581)

- Notifikasi aktif (`kosalla-api/app/Notifications`), semuanya `MailMessage::view(...)`:
  - `TicketCreatedNotification` (ShouldQueue) → `emails.ticket-created`. Dikirim dari `TicketController::store` (`ticket.create`) dan `PortalTicketController::store` (`portal.ticket.create`) ke: `getRecipientsForTicket()` (tim + semua user org) + pembuat + PIC.
  - `TicketChatNotification` (ShouldQueue) → `emails.ticket-chat`. Dikirim dari `TicketCommentController::store` untuk komentar publik **dan** catatan internal (template sama, tanpa penanda). Penerima: tim (+ user org bila publik), tanpa pengirim; pengirim staf internal (role 1/2) ditambahkan lagi (konfirmasi, subjek "Konfirmasi: pesan Anda terkirim"); pelapor bila pengirim internal dan komentar publik; PIC; catatan internal difilter akhir hanya role 1/2.
  - `TicketClosedNotification` (ShouldQueue) → `emails.ticket-closed`. Dari `TicketCloseController::close` ke tim + user org + pembuat + PIC. `closed_at` diisi sebelum kirim.
  - `TicketTransferredNotification` (ShouldQueue) → `emails.ticket-transferred`. Dari `PortalTicketTransferController::transfer` ke anggota aktif tim tujuan yang lolos `mayReceive()` — **bisa termasuk custstaff se-organisasi** yang jadi anggota tim.
  - `PasswordResetLinkNotification` (tidak di-queue; dikirim dari job `SendPasswordResetLink`) → `emails.password-reset-link`.
  - `PasswordChangedNotification` (ShouldQueue) → `emails.password-changed`.
- Isi komentar (`ticket_comments.body`) dan `tickets.description_html` disanitasi saat disimpan dan sekarang dicetak mentah (`{!! !!}`) di email. Tetap begitu.
- Tidak ada test yang mengunci daftar penerima; `tests/Feature/Notification/TicketNotificationsTest.php` hanya cek `via()` dan subjek tidak kosong.
- Nilai status: `open`, `in_progress`, `resolved`, `closed` (+ `pending` di UI). Prioritas: `low`, `normal`, `high` (factory memakai `medium`).

## Desain B (diambil dari prototipe)

Warna: hijau tua `#0f766e` (kop, tombol), hijau `#0d9488` (inisial, tautan), mint `#ccfbf1` (pita), teks `#1f2a30`/`#3d4b51`, abu `#5f6f75`, garis `#e3e8ea`, latar luar `#e8eef0`, latar data/kaki `#f6f8f9`, kuning catatan internal: latar `#fffbeb`, garis `#f2c94c`, teks `#92400e`. Font `'Segoe UI',Arial,Helvetica,sans-serif`; nomor tiket `Consolas,Menlo,monospace`.

Kerangka (lebar maks 600px, sudut 14px):
1. **Preheader** tersembunyi (teks pratinjau kotak masuk).
2. **Kop** hijau tua: kiri `KOSALLA` (teks, 18px, tebal, spasi huruf), kanan nomor tiket (monospace, `#99f6e4`) atau `Ticketing & KMS` untuk email akun.
3. **Pita**: mint berisi jenis email (huruf besar) — atau kuning untuk catatan internal: **"Catatan internal** · hanya untuk staf Viriya. Customer tidak menerima email ini."
4. **Judul** (22px, tebal) = subjek tiket / judul email akun, lalu **kalimat pembuka**.
5. **Kotak pesan** (opsional): inisial bulat 32px + nama + meta (asal · waktu) + isi. Versi internal kuning.
6. **Data dua kolom** (opsional): label kecil huruf besar + nilai; status sebagai pil (Open biru muda, lainnya abu). Kolom kosong tidak ditampilkan.
7. **Tombol** selebar kartu + "Tombol tidak bisa diklik? Buka <alamat lengkap>".
8. **Teks setelah tombol** (opsional).
9. **Kaki**: alasan menerima + "Email otomatis dari Kosalla. Membalas email ini tidak masuk ke tiket, jadi balas lewat Kosalla." + "**Viriya** · Ticketing & KMS". Email akun (lupa/ganti password, tanpa tiket) memakai "Email otomatis dari Kosalla, jangan dibalas." sebagai gantinya.

## Per email

Format subjek mengikuti prototipe: `[<nomor tiket>] <jenis>: <subjek tiket>`. Tautan tiket tetap `FRONTEND_URL/portal/tickets/{id}`.

| Email | Subjek | Pita | Pembuka | Kotak pesan | Data | Tombol | Setelah tombol |
|---|---|---|---|---|---|---|---|
| Tiket baru | `[NO] Tiket baru: S` | TIKET BARU | **Pembuat** dari *org* membuat tiket baru. | "Detail masalah" · waktu dibuat · `description_html` | Nomor tiket, Organisasi (· lokasi), Produk, Status, Prioritas, Kategori, Kata kunci, Tanggal diminta, Perkiraan selesai | Buka tiket | — |
| Balasan | `[NO] Balasan dari Nama: S` | BALASAN BARU | **Nama** dari *asal* membalas tiket ini. | nama · asal · waktu · isi | Status, PIC | Balas di Kosalla | — |
| Catatan internal | `[NO] Catatan internal dari Nama: S` | kuning | **Nama** menulis catatan internal di tiket *org*. | kuning, meta "catatan internal · waktu" | — | Buka tiket | — |
| Konfirmasi balasan (ke staf pengirim) | `[NO] Balasan Anda terkirim: S` | BALASAN TERKIRIM | Balasan Anda di tiket **org** sudah terkirim ke customer. | nama · "Anda" · waktu | Status, Pelapor | Buka tiket | — |
| Konfirmasi catatan internal (ke staf pengirim) | `[NO] Catatan internal Anda tersimpan: S` *(keputusan Claude)* | kuning | Catatan internal Anda di tiket **org** sudah tersimpan. | kuning | — | Buka tiket | — |
| Tiket ditutup | `[NO] Tiket ditutup: S` | TIKET DITUTUP | Tiket ini sudah ditutup oleh **Nama** pada *waktu*. (tanpa "oleh" bila nama kosong) | "Pesan terakhir dari Nama" · asal · waktu — pesan **non-internal** terakhir; tidak ada → kotak tidak tampil | Status (Closed), Dibuat (waktu oleh pembuat), Lama penanganan | Lihat tiket | Masalahnya muncul lagi? Buat tiket baru dan sebutkan nomor **NO**. |
| Tiket ditransfer | `[NO] Dipindah ke Tim: S` | TIKET DIPINDAH KE TIM ANDA | **Oleh** memindahkan tiket ini dari **Tim asal** ke **Tim tujuan**. | "Alasan" · oleh · waktu kirim · catatan (teks, di-escape) | Nomor tiket, Organisasi, Produk, Status, Prioritas, Pelapor | Buka tiket | — (lihat keputusan) |
| Lupa password | `Buat password baru akun Kosalla` (tetap) | AKUN KOSALLA | Halo *nama*, kami menerima permintaan membuat password baru untuk akun **email**. | — | — | Buat password baru | Tautan ini berlaku 60 menit, sampai **waktu**, dan hanya bisa dipakai sekali. / Bukan Anda yang meminta? Abaikan email ini. Password Anda tidak berubah. |
| Password diganti | `Password akun Kosalla Anda baru saja diganti` (tetap) | AKUN KOSALLA | Halo *nama*, password akun Kosalla **email** diganti pada **waktu**. Semua perangkat yang sedang masuk sudah dikeluarkan. | — | — | Masuk ke Kosalla *(keputusan Claude)* | Kalau bukan Anda yang mengganti, segera hubungi Admin Viriya. |

Aturan bersama:
- **Asal** pengirim: "Viriya" bila role 1/2, selain itu nama organisasi pengirim (cadangan: organisasi tiket).
- **Inisial**: huruf pertama dua kata pertama nama, huruf besar (`Andi Pratama` → `AP`).
- **Waktu**: `Asia/Jakarta`, locale `id`, `j M Y, H.i` + ` WIB`. Tanggal saja: `j M Y`.
- **Lama penanganan** (`created_at` → `closed_at`, atau sekarang bila kosong): `4 hari 6 jam` / `4 hari` / `3 jam 5 menit` / `3 jam` / `12 menit` — sama dengan `formatDuration` di fitur Ringkasan tiket.
- **Label status**: open→Open, in_progress→In Progress, resolved→Resolved, closed→Closed, pending→Pending, lainnya → kata dipisah spasi, huruf awal besar. Ini nama status yang sama dengan di aplikasi, seperti di prototipe *(keputusan Claude)*.
- **Label prioritas**: low→Rendah, normal→Normal, medium→Sedang, high→Tinggi, urgent→Mendesak, lainnya → huruf awal besar *(keputusan Claude)*.
- **Preheader**: tiket baru "Nama dari org membuat tiket baru."; balasan/catatan → cuplikan teks isi (tanpa tag, maks 140 huruf); konfirmasi → "Balasan Anda di tiket org sudah terkirim." / "Catatan internal Anda sudah tersimpan."; ditutup "Tiket ditutup oleh Nama. Lama penanganan X."; transfer "Oleh memindahkan tiket dari A ke B."; reset "Tautan berlaku 60 menit dan hanya bisa dipakai sekali."; password diganti "Password akun Anda diganti pada waktu.". Preheader catatan internal hanya terkirim ke staf, sama dengan isinya.
- **Alasan menerima** (dihitung per penerima, urut pertama yang cocok) *(keputusan Claude, prototipe memakai contoh per tim yang butuh query tambahan)*:
  1. Penerima = penulis pesan (konfirmasi): "…sebagai konfirmasi balasan yang Anda kirim." / "…sebagai konfirmasi catatan internal yang Anda tulis."
  2. Transfer: "…karena Anda anggota <tim tujuan>."
  3. Penerima = PIC: "…karena Anda PIC tiket ini."
  4. Penerima = pembuat: "…karena Anda pelapor tiket ini."
  5. Role 1/2: "…karena Anda staf Viriya yang menangani tiket <org>."
  6. Lainnya: "…karena Anda pengguna <org>." (tanpa org: "…karena Anda terkait dengan tiket ini.")
  - Reset: "Email ini dikirim karena ada permintaan lupa password di halaman masuk Kosalla." Password diganti: "Email ini dikirim karena password akun Anda diganti lewat fitur lupa password."

## Keamanan isi

- Nama, subjek tiket, nama tim, catatan transfer, email: di-escape (`{{ }}`). Isi komentar dan deskripsi: tetap mentah seperti sekarang (sudah disanitasi saat simpan).
- Email "tiket ditutup" mengambil pesan terakhir dengan `is_internal = false` saja.
- Varian catatan internal ditentukan dari `comment->is_internal`, bukan dari penerima; penerima tetap difilter controller (role 1/2).
- Email balasan publik tidak boleh memuat kata "Catatan internal".

## Keputusan Claude (ringkas)

- Logo teks `KOSALLA` (butir terbuka prototipe).
- Kalimat pembuka balasan "membalas tiket ini" (prototipe "tiket Anda") karena email yang sama juga ke staf.
- Konfirmasi catatan internal punya subjek dan pembuka sendiri (prototipe hanya punya konfirmasi balasan).
- Email transfer **tanpa** kalimat "Customer tidak menerima email ini." dari prototipe: anggota tim tujuan bisa custstaff se-organisasi, jadi kalimat itu bisa salah.
- Email password diganti diberi tombol "Masuk ke Kosalla" ke `FRONTEND_URL/login` (prototipe tidak punya email ini; aturan lama "tanpa tautan reset" tetap terpenuhi).
- Alasan menerima dihitung dari peran penerima (lihat di atas), bukan nama tim.
- Label status tetap istilah aplikasi (Open, Closed, …), prioritas diterjemahkan.
- Kerangka dibuat sebagai komponen Blade anonim `resources/views/components/email/*` + helper `App\Support\EmailFormat`.
- `TicketCommentNotification` + `ticket-comment.blade.php` (tak terpakai) tidak diubah.
- Inisial di kotak pesan diambil dari orangnya (pembuat tiket di "Detail masalah", penulis di "Pesan terakhir dari …", pemindah di "Alasan"), bukan dari judul kotak seperti di prototipe (`DM` untuk "Detail masalah").
- Sapaan email akun memakai nama depan ("Halo Hendra"), seperti prototipe.
- `TicketTransferredNotification` mendapat argumen opsional terakhir `transferredAt` (default saat notifikasi dibuat); properti nullable supaya job antrean yang dibuat sebelum deploy tetap terkirim.

## Test

- **Karakterisasi pengiriman dulu** (ditulis dan hijau SEBELUM kode diubah, tetap hijau sesudahnya): untuk tiket baru (admin + portal), balasan publik dari customer, balasan publik dari staf (konfirmasi + pelapor + PIC), catatan internal (hanya role 1/2, PIC custstaff tidak, pengirim dapat konfirmasi), tiket ditutup, transfer, lupa password → daftar penerima persis dan jumlah total kiriman.
- Helper format: tanggal WIB, durasi, inisial, label, cuplikan.
- Render tiap email: subjek, nomor tiket di kop, pita jenis, URL tombol, alasan, kolom kosong hilang, escape.
- Catatan internal: pita kuning + subjek "Catatan internal"; balasan publik tidak memuat "Catatan internal".
- Tiket ditutup: memuat pesan publik terakhir, **tidak** memuat isi catatan internal walau catatan itu lebih baru.
- Semua email: tanpa `<style>`, tanpa `<link`, tanpa `<img`, tanpa kata Inggris lama (`View Ticket`, `Basic Information`).
