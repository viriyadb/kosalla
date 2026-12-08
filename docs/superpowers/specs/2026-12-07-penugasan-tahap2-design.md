# Penugasan tahap 2: Ketersediaan PIC (fitur 10) + Tiket Saya (fitur 13) — desain

Status: keputusan dari mockup gelombang 2 (`docs/kosalla-fase-2/prototipe/13-mockup-gelombang-2.html` di checkout utama, layar 10 dan 13) dan memori `kosalla-phase2-scope.md` ("Disetujui juga lewat prototipe: Ketersediaan PIC ..."). Dikerjakan inline (permintaan user 2026-12-07).
Branch: `feat/penugasan`, di atas tahap 1 (`2026-12-07-penugasan-tahap1-design.md`, bagian "Yang bisa dipakai tahap 2").

## Kenapa

- PIC otomatis (fitur 9) belum tahu siapa yang cuti atau sakit, jadi tiket bisa jatuh ke orang yang tidak ada. Team Lead juga tidak punya tempat untuk melihat beban tiap anggota dan memindahkan tiket orang yang sedang tidak ada.
- Engineer tidak punya daftar tiket miliknya sendiri; yang ada hanya daftar tiket organisasi.

## Tujuan

- Team Lead menandai anggota divisinya **tidak tersedia sampai tanggal tertentu** dengan alasan. Selama itu PIC otomatis (saat tiket baru, lempar, dan sweep) melewati orang tersebut. Setelah tanggal lewat, statusnya kembali sendiri tanpa perlu diubah.
- Team Lead melihat beban kerja anggota (tiket aktif, kapan terakhir dapat tiket) dan **mengalihkan tiket aktif** seseorang: centang per tiket, bagi otomatis atau ke satu orang, lihat perkiraan hasil sebelum menyimpan. Setiap pengalihan tercatat di riwayat tiket sebagai pergantian PIC.
- Engineer punya halaman **Tiket Saya**: tiket aktif yang ia pegang, urut prioritas tertinggi lalu yang paling lama menunggu.

## Bukan tujuan

- Tab "Disebut di tiket" di Tiket Saya: ikut fitur 14 Mention (tahap berikutnya).
- Engineer menandai dirinya sendiri tidak tersedia (lihat "Belum diputuskan").
- Tiket aktif otomatis pindah saat seseorang ditandai tidak tersedia. Pemindahan selalu lewat "Alihkan tiket aktif".

## Gagal kalau (anti-goal)

- Orang yang tidak tersedia tetap dipilih PIC otomatis.
- Team Lead bisa menandai atau mengalihkan tiket orang di luar divisinya, atau mengalihkan tiket yang bukan milik divisinya.
- Pengalihan sebagian tersimpan lalu gagal di tengah (harus semua atau tidak sama sekali).
- Tiket Saya menampilkan tiket yang bukan dipegang user itu, atau tiket yang sudah ditutup.

## Desain

### Data

Tabel baru `user_unavailabilities`: `user_id`, `until_date` (date, termasuk hari itu), `reason` (`Cuti` | `Sakit` | `Dinas luar` | `Lainnya`), `note` (nullable, maks 500), `created_by`, `ended_at` + `ended_by` (diisi saat "Tandai tersedia"), timestamps. Satu orang paling banyak punya satu periode aktif: menandai lagi mengakhiri periode lama dulu.

Periode **aktif** pada waktu `$at`: `ended_at` kosong dan `until_date >= tanggal $at di Asia/Jakarta`. Tanggal lewat = otomatis tersedia lagi, tanpa cron.

`DatabaseAvailability implements AvailabilityChecker` menggantikan `AlwaysAvailable` di `AppServiceProvider`. Label status: `"{alasan} s.d. {j M}"`, bulan bahasa Indonesia (contoh `Cuti s.d. 28 Nov`, `Sakit s.d. 2 Des`). Label ini otomatis tampil di tabel kandidat ganti PIC (fitur 9).

### Siapa boleh

- Menandai/mengakhiri ketidaktersediaan dan mengalihkan tiket: **Team Lead aktif divisi aktif** tempat orang itu anggota aktif, atau **superadmin**.
- Tanggal "sampai" minimal hari ini, maksimal 365 hari ke depan. *(keputusan Claude)*
- Tiket Saya: staf Viriya (superadmin dan viriyastaff). Customer ditolak.

### API (prefix `/api/portal`, staf Viriya)

- `GET availability` → divisi yang dipimpin user (superadmin: semua divisi aktif), tiap divisi berisi anggota dari `PicPicker::candidates()` ditambah `unavailable_until`, `unavailable_reason`, `unavailable_note`.
- `POST availability/{user}` `{team_group_id, until, reason, note?}` → tandai tidak tersedia.
- `DELETE availability/{user}?team_group_id=` → tandai tersedia lagi.
- `GET teams/{team}/members/{user}/tickets` → tiket aktif user itu di divisi itu (nomor, subject, organisasi, prioritas, dibuat).
- `POST teams/{team}/members/{user}/reassign` `{ticket_ids[], mode: auto|one, to_user_id?, dry_run?}` → rencana pengalihan. Kalau `dry_run` bernilai benar, hanya mengembalikan perkiraan. Kalau tidak, menjalankan `TicketAssignmentService::changePic` untuk tiap tiket dalam satu transaksi, lalu mengirim email ganti PIC yang sama seperti ganti manual.
  - Tiket harus aktif, divisinya `{team}`, dan PIC-nya `{user}`. Tujuan harus anggota divisi yang **tersedia** dan bukan `{user}`.
  - `auto`: tiket diurut prioritas tertinggi (high > normal > low) lalu yang paling lama dibuat. Tiap tiket diberikan ke anggota tersedia dengan beban paling ringan (beban dihitung ulang setelah tiap tiket), seri ke yang paling lama tidak dapat tiket, lalu id. Aturannya sama dengan PIC otomatis.
  - `one`: semua tiket ke `to_user_id`.
  - Alasan di riwayat: alasan ketidaktersediaan orang itu kalau ada di daftar alasan ganti PIC (Cuti/Sakit/Dinas luar), selain itu `Beban kerja`. Catatan: `Dialihkan dari {nama}`. *(keputusan Claude)*
- `GET my-tickets` → tiket aktif dengan `assigned_to` = user. Kolom: nomor, subject, organisasi, prioritas, `waiting_since`, `last_public_from` (`customer` | `viriya` | null).
  - `waiting_since`: waktu pesan publik terakhir, atau waktu tiket dibuat kalau belum ada pesan publik. Catatan internal tidak dihitung.
  - Urutan: prioritas tertinggi, lalu `waiting_since` paling lama.
- `/api/auth/me` ditambah `is_team_lead` (Team Lead aktif di divisi aktif) untuk menu.

### Web

- Menu portal staf: **Tiket Saya** (`/portal/my-tickets`) untuk semua staf. **Ketersediaan PIC** (`/portal/availability`) untuk Team Lead dan superadmin.
- Ketersediaan PIC, per divisi, tabel: Anggota (nama, Team Lead/Engineer), Ketersediaan (Tersedia / Tidak tersedia s.d. tanggal + alasan), Tiket aktif (angka + bar), Terakhir dapat tiket, Aksi.
  - Aksi "Tandai tidak tersedia" membuka dialog: sampai tanggal, alasan, catatan.
  - Aksi "Tandai tersedia" mengakhiri periode.
  - Aksi "Alihkan tiket aktif" (kalau ada tiket) membuka dialog: centang tiket, cara membagi (otomatis / satu orang), lalu tabel "Perkiraan hasil" dari `dry_run` yang diperbarui setiap pilihan berubah, lalu tombol "Simpan pengalihan".
  - Kalimat di bawah tabel: "Status kembali sendiri. Setelah tanggal lewat, anggota otomatis dihitung lagi oleh PIC otomatis."
- Tiket Saya: judul, keterangan urutan, tabel Tiket (nomor + subject, tautan ke detail), Organisasi, Prioritas, Menunggu (durasi), Terakhir (Customer/Viriya).

## Belum diputuskan

- Engineer boleh menandai dirinya sendiri tidak tersedia, atau hanya Team Lead. Tahap ini: hanya Team Lead dan superadmin.
- Tab "Disebut di tiket" menyusul di fitur 14.

## Test

- **API:**
  - checker aktif/berakhir/lewat tanggal dan labelnya;
  - PicPicker melewati orang yang tidak tersedia saat tiket baru dan sweep;
  - otorisasi tandai/akhiri (Team Lead divisi lain, engineer, dan customer ditolak);
  - validasi tanggal;
  - satu periode aktif per orang;
  - rencana `auto` dan `one` (urutan prioritas, beban dihitung ulang);
  - `dry_run` tidak menulis apa pun;
  - eksekusi mencatat `pic_changed` per tiket;
  - tiket di luar divisi atau milik orang lain → 422 tanpa perubahan;
  - tidak ada tujuan tersedia → 422;
  - `my-tickets` hanya tiket aktif milik user, urutan, `waiting_since`/`last_public_from` tanpa catatan internal, customer ditolak;
  - `is_team_lead` di `/auth/me`.
- **WEB:** helper API dan halaman (render, dialog tandai, perkiraan pengalihan, menu sesuai peran).

## Catatan implementasi (2026-12-07)

- Pengalihan memeriksa ulang tiket dengan kunci baris di dalam transaksi. Kalau ada tiket yang berubah sejak perkiraan dihitung (diganti PIC, dilempar, ditutup), semuanya dibatalkan dengan 422 "Sebagian tiket baru saja berubah. Muat ulang lalu coba lagi." *(keputusan Claude)*
- Email ganti PIC dipindah ke `PicChangeNotifier`, dipakai ganti manual dan pengalihan. Penerima tidak berubah: PIC baru, dan PIC lama kalau berbeda.
- Tombol "Alihkan tiket aktif" muncul kalau `active_count > 0`. Angka ini lintas divisi, padahal yang dipindah hanya tiket di divisi itu. Kalau semua tiketnya di divisi lain, dialog tampil kosong. *(minor, dibiarkan)*
- Tiket Saya: tiket dengan `is_internal` NULL dianggap pesan publik, sama dengan perlakuan di tempat lain.
