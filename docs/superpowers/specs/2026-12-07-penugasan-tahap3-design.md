# Penugasan tahap 3: Routing via PM (fitur 12) — desain

Status: keputusan dari prototipe penugasan (`docs/kosalla-fase-2/prototipe/1-penugasan.html`, disetujui user 13 Nov: "nah ini cocok"), memori `kosalla-phase2-scope.md` ("Paket penugasan"), dan mockup gelombang 2 layar 12. Dikerjakan inline. Konfirmasi user 2026-12-07: PM bukan role sendiri, tetapi staf biasa yang dipilih Admin per proyek.
Branch: `feat/penugasan`, di atas tahap 1 dan 2.

## Kenapa

- Proyek ber-PM melibatkan dua divisi atau lebih. Yang tahu tiket itu urusan divisi mana adalah PM, bukan produk.
- Kolom proyek di tiket sekarang hanya teks bebas (`tickets.project`), dan belum ada data proyek maupun PM.

## Tujuan

- Admin Viriya (superadmin) mengatur data **Proyek**: organisasi customer, nama, PM (opsional), divisi yang terlibat, dan aktif/nonaktif.
- Customer memilih proyek dari daftar proyek aktif organisasinya saat membuat tiket.
- **Proyek dengan PM**: tiket masuk antrean **Distribusi Tiket** milik PM, belum punya divisi maupun PIC. PM memilih divisi dari divisi yang terlibat di proyek, lalu sistem memilih PIC otomatis di divisi itu (aturan fitur 9/10).
- **Proyek tanpa PM**, atau tiket tanpa proyek: alur sekarang, yaitu divisi dari produk lalu PIC otomatis.
- Menu Distribusi Tiket muncul kalau user menjadi PM di minimal satu proyek aktif.

## Bukan tujuan

- Ringkasan Proyek untuk PM dan aksi massal Team Lead (usulan prototipe yang belum diputuskan).
- Mengubah tiket lama: kolom teks `project` tetap ada dan tidak dimigrasikan.

## Gagal kalau

- Tiket proyek ber-PM langsung mendapat divisi atau PIC dari produk.
- PM bisa memilih divisi yang tidak terlibat di proyek, atau mendistribusikan tiket proyek orang lain.
- Customer bisa memakai proyek organisasi lain atau proyek nonaktif.

## Desain

### Data

- `projects`: `organization_id`, `name` (unik per organisasi), `pm_user_id` (nullable), `is_active`, timestamps.
- `project_team_groups`: `project_id`, `team_group_id` (divisi yang terlibat).
- `tickets.project_id` (nullable). Kolom teks `tickets.project` diisi nama proyek supaya tampilan lama tetap jalan.
- Validasi Admin:
  - PM harus staf Viriya (superadmin atau viriyastaff).
  - Divisi harus aktif dan sudah di-attach ke organisasi proyek.
  - Minimal satu divisi.

### Tiket baru

- `project_id` divalidasi: proyek aktif milik organisasi tiket.
- Proyek punya PM:
  - Riwayat `created`, lalu event baru `pm_queued` (ke PM).
  - Tiket tidak punya divisi dan PIC.
  - Email "tiket baru" sisi Viriya hanya ke PM. Sisi customer tidak berubah.
- Selain itu, alur tahap 1.

### Distribusi oleh PM

- `GET /api/portal/distribution` → antrean PM: tiket aktif proyek yang PM-nya user ini, belum punya divisi dan PIC. Isinya nomor, subject, proyek, organisasi, prioritas, dibuat, dan pilihan divisi proyek. Ditambah daftar "Sudah didistribusikan hari ini" oleh user ini.
- `POST /api/portal/tickets/{ticket}/distribute {team_group_id}`:
  - Hanya PM proyek tiket itu.
  - Tiket harus masih di antrean (dicek ulang dengan kunci baris).
  - Divisi harus salah satu divisi proyek.
  - Riwayat `distributed` (actor = PM, catatan "Dipilih PM dari N divisi proyek"), lalu PIC otomatis (`pic_auto`, atau `pic_waiting` kalau tidak ada yang tersedia).
  - Email ke PIC baru (pemberitahuan penugasan yang sudah ada).
- PM boleh membuka detail tiket proyeknya walau timnya tidak di-attach ke organisasi itu.
- `/api/auth/me` ditambah `is_pm`.
- **Riwayat:**
  - Staf melihat "Masuk antrean Distribusi Tiket" dengan detail "PM: {nama}".
  - Customer melihat "Tiket diterima tim Viriya".

### Web

- Admin `/admin/projects`: daftar proyek (organisasi, nama, PM, divisi, status) dan dialog tambah/ubah.
- Form tiket baru: pilihan **Proyek** ("Tanpa proyek" + proyek organisasi) menggantikan input teks bebas.
  - Kalau proyek punya PM, muncul keterangan: "Tiket diteruskan ke {PM} untuk ditentukan divisinya."
- Portal `/portal/distribution` (menu "Distribusi Tiket" untuk PM):
  - Tabel menunggu distribusi: Tiket, Proyek, Prioritas, Menunggu, pilihan Divisi, tombol "Distribusikan".
  - Tabel "Sudah didistribusikan hari ini": Tiket, Divisi, PIC otomatis.
  - Keterangan: proyek tanpa PM tetap memakai alur produk.

## Belum diputuskan / catatan

- Tiket antrean PM tergolong "belum terdistribusi". Sesuai keputusan user di tahap 1, Team Lead tim yang di-attach ke organisasi juga bisa memilih PIC untuk tiket itu, misalnya saat PM tidak ada. *(dibiarkan sebagai jalan cadangan, keputusan Claude)*
- Kalau PM proyek dihapus atau proyek dinonaktifkan saat masih ada tiket di antrean, tiket tetap di antrean PM lama. Team Lead masih bisa memakai jalan cadangan di atas. *(keputusan Claude)*

## Test

- **API:**
  - CRUD proyek dan validasinya;
  - daftar proyek portal per organisasi;
  - tiket proyek ber-PM masuk antrean (tanpa divisi/PIC, email ke PM);
  - proyek tanpa PM tetap alur produk;
  - proyek organisasi lain atau nonaktif ditolak;
  - antrean PM;
  - distribusi sukses, distribusi divisi di luar proyek, distribusi oleh bukan PM, dan tiket yang sudah didistribusikan;
  - PM bisa membuka detail;
  - riwayat staf dan customer;
  - `is_pm`.
- **WEB:** helper, halaman Distribusi, pilihan proyek di form tiket, halaman admin proyek, dan menu.
