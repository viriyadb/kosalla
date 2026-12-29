# Penugasan tahap 4: Mention rekan (fitur 14) + Role CEO (fitur 15) — desain

Status: bagian terakhir Gelombang 2. Mockup G2 sudah ACC; user minta dikerjakan inline ("pake inline dlu aja deh"). Dasar catatan internal (fitur 13a, branch `feat/catatan-internal`) sudah di-merge ke `feat/penugasan`.

## Fitur 14 — Mention rekan

### Perilaku

- Hanya di **tab Catatan internal**, hanya **staf Viriya** (master_role 1/2). Balasan publik ke customer tidak bisa menyebut rekan.
- Di atas editor catatan internal ada baris **"Sebut rekan"**: tombol tambah → daftar staf Viriya (cari nama) → dipilih jadi chip. Kotak balasan memakai editor rich text, jadi pemilih chip lebih andal daripada mengetik `@` di dalam editor.
- Catatan yang menyebut rekan menampilkan baris **"Menyebut: @Sari, @Budi"** di atas isinya.
- Yang disebut:
  - mendapat **email** "{pengirim} menyebut Anda di catatan internal" (ringkasan catatan + tautan tiket). Ia tidak dikirimi email catatan internal biasa untuk catatan yang sama, supaya tidak dobel;
  - ~~boleh membuka tiket itu walau timnya tidak di-attach~~ — **DIUBAH 2026-12-08 (user, saat uji):** mention ikut batas akses tiket. Yang bisa disebut hanya orang yang sudah boleh melihat tiket: anggota aktif semua tim yang di-attach ke organisasi tiket (satu org bisa dua tim), PM proyek tiket, CEO, superadmin. Disebut tidak memberi akses baru. Daftar: divisi tiket dulu, lalu urut nama, dengan label tim;
  - melihat tiketnya di **Tiket Saya → tab "Disebut di tiket"** selama tiket belum closed, dengan keterangan "Disebut oleh {nama}". Urutan sama dengan tab Dipegang: prioritas, lalu paling lama menunggu.
- **PIC tidak berubah.**
- Tidak bisa menyebut diri sendiri; nama yang tidak valid (bukan staf Viriya / tidak ada) diabaikan diam-diam; maksimal 10 nama per catatan.
- Lonceng notifikasi (fitur 4) belum ada di branch ini → hanya email dulu. Akun nonaktif (fitur 8, Gelombang 1) belum ada di branch ini → saat digabung, staf nonaktif dikeluarkan dari daftar kandidat.

### API

- Tabel `ticket_mentions`: `ticket_id`, `ticket_comment_id`, `user_id` (yang disebut), `mentioned_by`, timestamps; unik `(ticket_comment_id, user_id)`; indeks `(user_id, ticket_id)`.
- `POST /api/tickets/{ticket}/comments` menerima `mention_ids[]`. Diproses hanya bila pengirim staf **dan** `is_internal=1`.
- `GET /api/portal/tickets/{ticket}/mention-candidates` → `[{id, name, team}]` orang yang boleh melihat tiket (lihat di atas), divisi tiket dulu, tanpa diri sendiri; wajib `canView`. Juga bisa disebut dengan mengetik `@` di editor catatan internal.
- Daftar/format komentar menambah `mentions: [{id, name}]`.
- `GET /api/portal/my-tickets` menambah kunci `mentioned` (baris sama seperti `data` + `mentioned_by`, `mentioned_at`): tiket belum closed tempat user disebut dan bukan PIC-nya.
- `TicketAccessService::canView` **tidak** berubah karena mention (dicabut 2026-12-08).

## Fitur 15 — Role CEO

### Keputusan bentuk

User: "ada penambahan role baru di viriya staff". Dibuat sebagai **penanda `users.is_ceo`** pada akun viriyastaff (master_role 2), bukan master_role baru. Alasannya:
- semua aturan "staf Viriya" yang sudah ada otomatis berlaku: label **VIRIYA** di balasan, boleh catatan internal, boleh membalas tiket closed, tidak ada menu superadmin;
- tidak perlu mengubah ±40 pengecekan `[1, 2]` yang tersebar.

### Perilaku

- Admin mencentang **"CEO — lihat dan balas semua tiket"** di form user (hanya untuk role Viriya Staff; role lain dipaksa false).
- CEO **melihat semua tiket dari semua organisasi** (daftar, detail, riwayat, lampiran), tidak dibatasi tim.
- CEO bisa membalas (publik dan catatan internal) dan menyebut rekan. Customer melihat label VIRIYA, tanpa penanda CEO.
- CEO **tidak** dipilih jadi PIC otomatis (pemilihan PIC dan daftar kandidat mengecualikan CEO).
- Menutup tiket dan mengganti PIC tetap mengikuti aturan yang ada (PIC / Team Lead / superadmin). Jadi CEO membaca dan membalas, tidak mengambil alih penugasan. *(Keputusan default; pertanyaan terbuka di mockup. Mudah dibuka bila user mau.)*
- Notifikasi email: CEO menerima seperti engineer, untuk semua organisasi: tiket baru, balasan customer, catatan internal. *(Keputusan default; volume bisa dibatasi nanti, misalnya ringkasan harian.)*
- Penilaian SLA (fitur 18) dikerjakan di Gelombang 3; CEO diberi akses saat itu.
- `/auth/me` menambah `is_ceo`.

## Bukan tujuan

- Lonceng (fitur 4), SLA (fitur 18), ringkasan harian untuk CEO.
