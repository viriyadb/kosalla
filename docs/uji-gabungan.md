# Uji lokal gabungan: Gelombang 1 + 2 + 3

Branch lokal `uji/gabungan` (worktree `.worktrees/uji-gabungan`) = `uji/gelombang-1` (8 fitur G1) + `feat/gelombang-3` (G2 penugasan + G3: lonceng, nonaktif akun, SLA dua arah, sisipkan artikel KB) + `feat/statistik-tiket` + `feat/pengingat-kontrak`.

Hanya untuk uji lokal. Jangan di-push dan jangan di-merge ke `main`.

Checklist G1 (fitur 1–8) tetap memakai `docs/uji-gelombang-1.md`. Dokumen ini menambah G2 dan G3.

Hasil cek setelah digabung: API 651 test lulus, WEB 428 test lulus, `tsc --noEmit` bersih.

Penyesuaian saat digabung (aturan G2 berlaku di atas test G1):
- Test karakterisasi email (G1 `email-baru`) dan data ringkasan (G1 `ringkasan-tiket`) memakai staf tanpa tim; sekarang stafnya anggota tim yang di-attach, penutup tiket superadmin.
- Lempar tiket: email sekarang hanya ke PIC baru di divisi tujuan (keputusan G2), bukan semua anggota tim tujuan. Test karakterisasinya diperbarui.
- Kotak balasan detail tiket: upload langsung saat dipilih (G1) + mention, "Masih kami kerjakan", sisipkan artikel KB (G2/G3) berjalan bersama.
- Superadmin selalu dialihkan dari portal, jadi Penilaian SLA juga ada di `/admin/sla`. Akibat pengalihan yang sama (perilaku lama): superadmin tidak melihat lonceng dan tidak memakai Ketersediaan PIC dari portal.

## 0. Sekali saja

1. `docker start kosalla-test-pg` (Postgres 17, port 54329).
2. `kosalla-api/.env` di worktree ini diarahkan ke DB **`kosalla_gabungan_dev`** (terpisah dari `kosalla_uji1_dev`, jadi uji G1 tidak terganggu). DB sudah di-migrate dan diisi `UjiGabunganSeeder`.
3. Catatan CA bundle PHP untuk captcha sama seperti panduan G1 (bagian 0 no. 2).

## 1. Menjalankan

Dari `C:\dev\kosalla_source_windows_20260609_103111\kosalla_app\.worktrees\uji-gabungan`.

API (`cd kosalla-api`), tiga terminal:

API di http://localhost:8000, dijalankan dari `kosalla-api/public`. Opsinya: OPcache aktif (±10x lebih cepat), batas upload 12 MB (bawaan PHP 2 MB), dan CA bundle supaya captcha bisa dicek ke Cloudflare. `php.ini` tidak perlu diubah.

```bash
cd kosalla-api/public
php -d zend_extension=opcache -d opcache.enable=1 -d opcache.enable_cli=1 -d opcache.revalidate_freq=2 \
    -d upload_max_filesize=12M -d post_max_size=64M \
    -d curl.cainfo="C:/Program Files/Git/usr/ssl/certs/ca-bundle.crt" -d openssl.cafile="C:/Program Files/Git/usr/ssl/certs/ca-bundle.crt" \
    -S 127.0.0.1:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
```

Terminal lain (dari `kosalla-api`):

```bash
php artisan queue:work         # WAJIB: email lewat antrean database
php artisan schedule:work      # sweep PIC menunggu, pembersihan lampiran & lonceng, email kontrak Senin
```

WEB: `pnpm -C apps/client dev` → http://localhost:3000

Email tidak dikirim keluar; isinya ada di `kosalla-api/storage/logs/laravel.log` (cari `Subject:`).

Data ulang dari nol:

```bash
docker exec kosalla-test-pg dropdb -U postgres kosalla_gabungan_dev
docker exec kosalla-test-pg createdb -U postgres kosalla_gabungan_dev
PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" php artisan migrate --force
php artisan db:seed --class=UjiGabunganSeeder --force
```

## 2. Akun uji (password semua `Uji12345!`)

| Email | Peran | Catatan |
|---|---|---|
| `admin@uji.test` | superadmin | selalu masuk `/admin` (portal dialihkan) |
| `staf@uji.test` | viriyastaff, **Team Lead** Tim Support Uji | menu Ketersediaan PIC |
| `andi@uji.test` | viriyastaff, engineer Tim Support Uji | PIC 14 tiket contoh |
| `dina@uji.test` | viriyastaff, Team Lead Tim Database Uji | untuk lempar divisi / distribusi |
| `rina@uji.test` | viriyastaff tanpa tim | **PM** proyek "Migrasi Data Gudang" (menu Distribusi Tiket) |
| `ceo@uji.test` | viriyastaff **CEO** | lihat & balas semua tiket, menu Penilaian SLA |
| `customer@uji.test` | custstaff PT Uji Gelombang | produk Oracle Database, kontrak aktif |

Data contoh: 14 tiket lama `TCK-UJI-0001…0014` (30 hari terakhir, sebagian closed, dengan balasan) untuk Statistik dan SLA; organisasi **PT Kontrak Habis** (habis 10 hari lalu) dan **PT Kontrak Segera** (habis 20 hari lagi).

## 3. Checklist G2 — Penugasan tiket

### 9. PIC otomatis
1. `customer@uji.test` membuat tiket baru dengan produk Oracle Database (tanpa proyek).
2. `staf@uji.test` buka tiketnya: kartu **Penugasan** menunjukkan PIC otomatis (yang tiket aktifnya paling sedikit) dan alasannya.
3. Email "DITUGASKAN KE ANDA" hanya ke PIC (di log).

### 10. Ketersediaan PIC
1. `staf@uji.test` → **Ketersediaan PIC**. Tandai `andi@uji.test` Cuti s.d. besok.
2. Buat tiket baru lagi sebagai customer: Andi tidak dipilih.
3. Di baris Andi, **Lihat tiket** → pilih tiket → **Alihkan** (bagi otomatis / ke satu orang), cek perkiraan hasil sebelum menyimpan.

### 11. Riwayat tiket
Detail tiket (staf): kartu **Riwayat** berisi dibuat, PIC dipilih, ganti PIC, lempar, ditutup. Customer melihat versi singkat tanpa nama internal.

### 12. Routing via PM
1. `customer@uji.test` → tiket baru → pilih **Proyek: Migrasi Data Gudang**. Keterangan "diteruskan ke Rina PM".
2. `rina@uji.test` → **Distribusi Tiket** → pilih divisi → PIC otomatis di divisi itu.
3. Sebelum didistribusi, status penugasan "Menunggu PM".

### 13. Tiket Saya
`andi@uji.test` → **Tiket Saya**: tab **Dipegang** (urut prioritas lalu paling lama menunggu) dan **Disebut di tiket**.

### 14. Mention rekan
1. `andi@uji.test` → detail tiket → tab **Catatan internal** → **Sebut rekan** → pilih Dina → kirim.
2. Catatan menampilkan "Menyebut: @Dina DBA". `dina@uji.test`: email "… menyebut Anda", lonceng, dan tiketnya ada di Tiket Saya → Disebut di tiket. Dina bisa membuka tiket itu walau timnya beda.

### 15. Role CEO
1. `ceo@uji.test` melihat **semua** tiket (termasuk TCK-UJI) dan bisa membalas. Customer melihat label VIRIYA.
2. CEO tidak bisa menutup / ganti PIC tiket orang lain, dan tidak pernah dipilih PIC otomatis.
3. `admin@uji.test` → Users → detail staf → **Role tambahan: CEO** (centang/lepas).

## 4. Checklist G3

### 16. Lonceng
1. Ikon lonceng di topbar portal dengan angka belum dibaca. Tab **Semua / Belum dibaca**, **Tandai semua dibaca**, klik item membuka tiket.
2. Pemicu: tiket ditugaskan / PIC diganti / dialihkan, PM dapat antrean, Team Lead saat tiket menunggu PIC, customer membalas (ke PIC), Viriya membalas (ke pelapor), mention, tiket ditutup. Pelaku tidak dapat lonceng atas tindakannya sendiri.
3. Angka diperbarui tiap 30 detik.

### 17. Nonaktifkan akun
1. `admin@uji.test` → Users → detail `andi@uji.test` → **Nonaktifkan akun**: ditolak kalau masih memegang tiket aktif ("Alihkan dulu lewat Ketersediaan PIC").
2. Nonaktifkan `customer@uji.test` (isi alasan): sesi customer yang sedang terbuka langsung keluar; login ditolak "Akun Anda dinonaktifkan…"; tidak dapat email reset password.
3. **Aktifkan lagi** → bisa login.
4. Hapus user yang pernah membuat tiket → "Akun ini punya jejak tiket. Nonaktifkan saja."

### 18. SLA dua arah
1. `admin@uji.test` → **Penilaian SLA** (`/admin/sla`, ada di daftar modul): tiket lewat target, penilaian per organisasi (30/90 hari), pengaturan target (jam/hari, jam kerja atau 24 jam) → Simpan.
2. `ceo@uji.test` → menu **Penilaian SLA** di portal: sama, tetapi pengaturan hanya bisa dilihat.
3. Staf membalas customer dengan centang **Masih kami kerjakan**: di kartu **SLA tiket ini** muncul giliran "Dikerjakan Viriya" (tidak dinilai), jam customer belum berjalan.
4. Catatan internal tidak mengubah giliran.

### 19. Statistik tiket
`admin@uji.test` → dashboard `/admin` → **Statistik tiket**: 4 angka, kalimat bertambah/berkurang, grafik masuk vs selesai (30 hari / 6 bulan / 12 bulan / Semua / Pilih tanggal), tiket per produk (klik = filter, chip bisa dihapus), dan tampilan tabel.

### 20. Pengingat kontrak
1. Dashboard `/admin`: kotak kuning "2 kontrak perlu ditindaklanjuti".
2. **Contracts** → "Kontrak perlu ditindaklanjuti": PT Kontrak Habis (Sudah habis), PT Kontrak Segera (30 hari lagi atau kurang).
3. **Catat tindak lanjut** (Lainnya wajib catatan) → tampil dengan nama Anda.
4. **Perpanjang** → form Create Contract terisi organisasi dan tanggal mulai = sehari setelah kontrak lama berakhir. Setelah disimpan, organisasi itu hilang dari daftar.
5. Email Senin: `php artisan contracts:remind` (langsung kirim ringkasan ke superadmin; lihat log).

### 21. Sisipkan artikel KB
1. Staf → tiket berproduk Oracle → tab Percakapan → **Sisipkan artikel KB**: saran dari subject + cari judul, "Dipakai di N tiket", maksimal 3.
2. Customer melihat kartu artikel di balasan dan **Baca artikel** di dalam halaman tiket.
3. Tidak tersedia di tab Catatan internal.

## 5. Yang sengaja diputuskan sendiri (bisa diubah)

- CEO: hanya baca & balas, email semua organisasi.
- Lonceng: tiap 30 detik, simpan 90 hari.
- Nonaktif: manual, email customer nonaktif tidak dialihkan.
- SLA: target sama untuk semua organisasi, berlaku ke belakang, libur nasional tidak dikecualikan, customer tidak melihat SLA, SLA lama tetap.
- Statistik: superadmin saja. Artikel KB: tidak di catatan internal.

## 6. Test otomatis

API: `php artisan test` (DB `kosalla_test`, harus sudah di-migrate). WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run` dan `npx tsc --noEmit`.
