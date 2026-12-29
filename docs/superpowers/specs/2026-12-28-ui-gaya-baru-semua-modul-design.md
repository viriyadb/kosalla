# Gaya baru untuk semua modul Kosalla (SPEC)

Tanggal: 28 Des 2026. Status: disetujui user ("untuk ui dari gua acc semua si").
Acuan visual: artifact 15 papan https://claude.ai/artifact/HYqWUpUSpJawHEKeFti2Nw. Acuan masalah: audit UI 28 Des 2026 (23 rute portal: 5 gaya baru, 8 campuran, 10 lama; 23 rute Admin gaya sendiri; 3 rute auth gaya ketiga; teks Inggris di 31 dari 49 rute).

## Maksud
Semua halaman Kosalla terasa satu produk: huruf, warna, pola judul, pola daftar, dan bahasa yang sama dengan Beranda "Lacak tiket" yang sudah jadi. Bukan fitur baru: perilaku, izin, dan data tidak berubah.

## Tujuan
1. Satu pola halaman di portal dan Admin: judul 40 px + satu kalimat penjelas, paling banyak satu tombol utama di kanan judul, saringan sebagai tombol bulat / pilihan, daftar bergaris (garis atas 2 px `--k-ink`, antar baris 1 px `--k-line`), lencana status berbahasa Indonesia.
2. Detail tiket (staf dan customer): percakapan di atas, kotak balas di bawahnya; keterangan tiket di kolom kanan "Tentang tiket ini".
3. Admin Console memakai warna petrol dan huruf Onest yang sama dengan portal; menu berbahasa Indonesia; halaman data menampilkan daftar dulu, formulir tambah/ubah muncul di panel samping.
4. Halaman masuk berwarna petrol dengan animasi cerita: customer kena kendala, lapor tiket, diterima, dikerjakan, selesai.
5. Seluruh teks yang tampil berbahasa Indonesia, kalimat biasa, tanpa istilah teknis.

## Bukan tujuan
- Tidak ada perubahan database, izin, atau aturan bisnis. Nilai yang dikirim ke API tetap. Satu-satunya tambahan API: kolom `sla` dan `pic_name` di daftar tiket untuk staf (lihat Keputusan terkunci).
- Halaman yang sudah gaya baru tidak dirombak: Beranda (customer, staf), Tiket saya (customer), Tiket Saya, Tiket Internal, Distribusi Tiket, Buat tiket, panel Sala, Admin: Pengaturan AI, Penilaian SLA, Log error, Proyek.
- `confirm()` bawaan browser (22 pemanggilan) tidak diganti di pekerjaan ini.
- Dashboard Admin tidak diubah cara memilih organisasinya (butuh API); hanya teksnya.
- Halaman `/portal/manage/user-articles/**` dan `/admin/user-articles/**` hanya ikut tema dan terjemahan menu; isinya tidak dirombak.

## Yang membuat ini gagal walau "jalan"
- Customer melihat SLA, "Menunggu Anda", catatan internal, atau apa pun soal jam pengerjaan.
- Ada tombol atau aksi yang hilang setelah tata letak diubah (unduh PDF, ganti PIC, tutup tiket, isi jam pengerjaan, draf AI, lampiran, catatan internal, saringan organisasi/tahun, hapus/ubah data admin).
- Angka di layar dikarang karena datanya tidak dikirim API.
- Rilis 30 Des terganggu: pekerjaan ini tetap di branch `feat/ui-rapikan` dan baru digabung ke `uji/gabungan` setelah user melihatnya di browser.

## Keputusan terkunci
- Token: `.portal-theme` (`app/globals.css:270`) adalah satu-satunya sumber warna/huruf; Admin memakai kelas yang sama. Warna baru tidak ditambah kecuali yang sudah ada di token (`--k-petrol`, `--k-petrol-2`, `--k-ink`, `--k-muted`, `--k-line`, `--k-paper`, `--k-marigold`, `--k-marigold-2`, `--k-signal`, `--k-violet`, `--k-violet-2`).
- Judul halaman: satu komponen `PageTitle` (portal) dan `PageHead` (Admin) dengan tampilan sama: h1 `text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]`, penjelas `text-base text-[var(--k-muted)]`.
- Tombol: utama `rounded-[10px] bg-[var(--k-petrol)] text-white font-semibold`, sekunder `rounded-[10px] border border-[var(--k-petrol)] text-[var(--k-petrol)]`; tinggi sentuh minimal 44 px.
- Lencana status: bulat penuh, 13 px tebal; tenang = `--k-petrol-2`/`--k-petrol`, perlu perhatian = `--k-marigold-2`/`#7a4a06`, bermasalah = `#fbe9e5`/`#8f2a18`, nonaktif = `slate-100`/`slate-700`.
- Daftar tiket staf: tiap baris menampilkan judul, nomor, organisasi, nama PIC, pelacak 3 tahap, dan sisa waktu SLA (label yang sama dengan Beranda staf: "Lewat 2j 05m", "35 mnt lagi", "Giliran customer", "Dikerjakan Viriya", "Tanpa SLA"). Untuk itu API daftar tiket (`GET /api/portal/tickets`) menambah dua kolom **hanya untuk staf (peran 1 dan 2)**: `sla` (hasil `SlaReportService::runningTurns`, bentuk `{side, minutes_left, late}` atau null) dan `pic_name` (nama pengguna `assigned_to` atau null). Customer tidak menerima kedua kolom itu. Ini satu-satunya perubahan API di pekerjaan ini (keputusan user 28 Des: "kenapa tidak menampilkan sisa waktu sla? kan barengan tanggal 30"). Kalimat ringkas di bawah judul: jumlah berjalan dan selesai dari `stage_counts`.
- Kotak tulis: mode `compact` (200–480 px) untuk balasan tiket dan Buat tiket; penulisan artikel dan pengumuman tetap 660 px.
- Panel samping Admin: dialog beraksesibilitas (`role="dialog"`, `aria-modal`, judul, tombol tutup, Escape menutup, fokus masuk ke panel dan kembali ke tombol pembuka). Formulir di dalamnya = formulir yang sama dengan sekarang (kolom, validasi, endpoint tidak berubah).
- Istilah menu Admin: Ringkasan (Overview), Data customer (External Setup), Tim internal (Internal); Pengguna, Organisasi, Cabang, Lokasi, Produk organisasi (Inventory Items), Katalog produk (Master Products), Kontrak, Pengumuman, Artikel pengguna, Engineer, Grup tim, Anggota tim, Tim organisasi, Proyek; Keluar (Logout).
- Animasi halaman masuk: CSS saja (tanpa pustaka), SVG sebaris, daur 12 detik, empat keterangan ("Ada kendala di sistem", "Lapor lewat tiket", "Tiket diterima, engineer mengerjakan", "Selesai, tiket ditutup"); `prefers-reduced-motion: reduce` = tanpa animasi dan gambar diam di keadaan selesai; `aria-hidden` untuk keterangan yang berganti, `role="img"` + `aria-label` untuk gambarnya. reCAPTCHA, alur masuk, dan lupa kata sandi tidak berubah.

## Diserahkan ke pembuat
Nama kelas pembantu, pemecahan komponen kecil, dan jumlah test di atas yang diwajibkan PLAN.
