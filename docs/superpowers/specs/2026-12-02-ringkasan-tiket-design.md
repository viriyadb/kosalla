# Ringkasan tiket (fitur 7, fase 2) — desain

Status: kandidat (belum ACC). User minta tetap dikerjakan di branch lokal `feat/ringkasan-tiket`: "kalo nanti ngga di acc toh di branch lain ini". Mockup acuan: mockup gabungan fase 2, fitur 7.

## Kenapa

Header detail tiket sekarang hanya berisi "Ticket Detail", status, dan "Ticket #<nomor>". Tanggal dibuat terselip di tabel detail. Kapan dan oleh siapa tiket ditutup, berapa lama tiket terbuka, dan siapa yang terakhir membalas tidak tampil, padahal datanya sudah tersimpan. Staf dan customer harus menggulir percakapan untuk tahu keadaan tiket.

## Tujuan

Satu baris fakta di bawah nomor tiket, untuk customer dan staf:

- **Dibuat** `<tanggal jam>` oleh `<nama pembuat>`
- **Ditutup** `<tanggal jam>` oleh `<nama penutup>` (hanya kalau tiket sudah ditutup)
- **Terbuka** `<durasi>` (tiket belum ditutup) atau **Lama penanganan** `<durasi>` (tiket sudah ditutup)
- **Pesan terakhir:** `<nama>` `<asal>`, `<kapan>` (hanya kalau ada balasan)

## Bukan tujuan

- Warna, peringatan, atau label umur tiket (ditolak 25 Nov: "label umur tunggu").
- Mengubah judul halaman, tabel detail, atau percakapan.
- Fitur lain yang membaca fakta ini (Tiket Saya, email).

## Gagal kalau

- Customer melihat catatan internal sebagai pesan terakhir.
- Tiket berstatus closed tampil "Terbuka …".
- Baris fakta tidak berubah setelah membalas atau menutup tiket tanpa memuat ulang halaman.

## Kondisi kode sekarang (dicek 2026-12-02)

- `PortalTicketController::show` mengembalikan `$ticket->toArray()` dengan relasi `creator` dimuat; kolom `closed_at` ikut, `closed_by` hanya id. Nama penutup belum ada.
- `TicketController` (daftar admin) sudah memakai pola `$t->setAttribute('closed_by_name', $t->closedBy?->name); $t->unsetRelation('closedBy');` karena relasi `closedBy` bentrok dengan kolom `closed_by` saat serialisasi. Ikuti pola ini.
- `TicketCloseController` mengisi `closed_at` + `closed_by`; `TicketStatusController` (reopen) mengosongkan keduanya.
- `GET /tickets/{id}/comments` mengembalikan balasan urut terbaru dulu; untuk custstaff sudah difilter `is_internal = false` di server. Tiap balasan membawa `user` (`name`, `master_role`, `master_role_id`) dan `is_internal`.
- FE: `apps/client/src/app/portal/tickets/[id]/page.tsx`. Header di sekitar baris 560–580. State `ticket`, `comments`, `meUser`; `loadTicket()` dipanggil ulang setelah tutup tiket dan `loadComments()` setelah membalas. Helper `isInternal(me)` dan `isViriyaUser(user)` sudah ada di file itu. Format tanggal `fmtDate()` (id-ID, zona browser).

## Keputusan

- **API:** `PortalTicketController::show` menambah `closed_by_name` (nama penutup atau `null`), dengan pola yang sama seperti `TicketController`. `closed_at` sudah ada.
- **Asal pengirim di "Pesan terakhir":**
  - Dilihat staf (superadmin/viriyastaff): `(catatan internal)` kalau `is_internal`, `(Viriya)` kalau pengirimnya staf Viriya, `(customer)` kalau bukan.
  - Dilihat customer: nama saja kalau pengirimnya customer, `(Viriya)` kalau staf. Catatan internal tidak pernah ada di data customer.
- **Kapan:** kurang dari 1 jam → `N menit lalu`; kurang dari 24 jam → `N jam lalu`; selebihnya tanggal-jam dengan `fmtDate`.
- **Durasi:** `N hari M jam` (jam dihilangkan kalau 0); di bawah sehari `N jam M menit` (menit dihilangkan kalau 0); di bawah sejam `N menit`.
- **Tiket closed tanpa `closed_at`** (tiket lama): tampilkan "Ditutup" tanpa waktu dan tanpa durasi, jangan "Terbuka".
- **Penutup tidak diketahui** (`closed_by_name` null): "Ditutup `<waktu>`" tanpa "oleh".
- Logika baris fakta dibuat sebagai fungsi murni di `src/lib` supaya bisa diuji, lalu dipakai di header halaman. Tampil sebagai teks abu-abu kecil dipisah titik tengah, tanpa warna status.
- Baris fakta dihitung ulang dari `ticket` dan `comments`, jadi otomatis berubah setelah `loadTicket()`/`loadComments()` yang sudah ada.

## Diserahkan ke builder

- Nama fungsi dan bentuk data keluaran di `src/lib`.
- Markup persis baris fakta, asal mengikuti gaya teks kecil yang ada di header.
