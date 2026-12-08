# Temuan uji gabungan (G1 + G2 + G3)

Catatan dari sesi uji lokal bersama user. Status: SELESAI = sudah diperbaiki dan digabung ke branch uji, CATAT = dikerjakan nanti.

| No | Langkah | Temuan | Branch asal | Status |
|---|---|---|---|---|
| 1 | Saran KB | Kata yang cocok hanya ditandai di judul, tidak di cuplikan; warna kuning terlalu pucat | `feat/saran-kb` | SELESAI (7d8c8a2 + stabilo tegas) |
| 2 | Saran KB | "Baca artikel" hanya teks, minta jadi tombol | `feat/saran-kb` | SELESAI (7d8c8a2) |
| 3 | Saran KB | Cuplikan selalu dari awal artikel, kata cocok di tengah isi tidak terlihat | `feat/saran-kb` | SELESAI (7d8c8a2) |
| 4 | Lupa password | Halaman Buat password baru: tambah ikon mata untuk melihat password (kedua kolom) | `feat/lupa-password` | SELESAI (c899deb) |
| 6 | Lupa password | Tautan reset yang terpotong (mis. `email=cust`) memunculkan "Permintaan gagal. Coba lagi sebentar lagi." karena 422 di kolom email tidak dikenali; seharusnya "Tautan ini sudah tidak berlaku. Minta tautan baru." | `feat/lupa-password` | SELESAI (c899deb) |
| 5 | Portal | Setelah dilempar ke login (mis. API mati), tujuan awal hilang: diarahkan ke `/portal`, bukan halaman yang dibuka (perilaku lama, bukan fase 2) | — | CATAT (opsional) |
| 7 | Lupa password | Password dengan spasi di depan/belakang diterima tanpa peringatan (user tak sengaja menyimpan " Uji12345!"). Standar umum: spasi tetap bagian password (tidak dipangkas); opsi: beri peringatan "Password diawali/diakhiri spasi" | `feat/lupa-password` | CATAT (tunggu keputusan) |
| 8 | Buat tiket | Lampiran 3 MB gagal "The file failed to upload.": `upload_max_filesize` PHP lokal 2 MB (bawaan). Lokal: API dijalankan dengan `-d upload_max_filesize=12M -d post_max_size=64M`. Pesan diganti Indonesia: "File gagal diunggah karena melebihi batas ukuran di server. Hubungi admin Viriya." (+ pesan 10 MB / jenis file). Produksi: pastikan cPanel `upload_max_filesize` >= 10M, `post_max_size` >= 12M | `feat/persentase-upload` | SELESAI (9467ce0) |
| 9 | Detail tiket | Bagian atas terasa janggal (judul generik "Ticket Detail", status dobel, tanggal panjang, isian kosong tebal). Dipilih usulan A (artifact WhjyV8yJhstG49Tpgrw7Hp): subjek jadi judul, nomor + lencana status di bawahnya, kartu Subject dihapus, sel "Terbuka/Ditangani", tanggal tanpa tahun kalau tahun ini, isian kosong abu-abu | `feat/ringkasan-tiket` | SELESAI (6362f4d) |
| 10 | Detail tiket | Kartu Ringkasan berlatar abu-abu "tenggelam"; disamakan dengan kartu Basic Information (kartu putih berjudul RINGKASAN, fakta dalam kotak) | `feat/ringkasan-tiket` | SELESAI (ca55462) |
| 11 | Detail tiket | Ringkasan "Menunggu: Balasan customer" walau balasan ditandai *Masih kami kerjakan* (beda dengan kartu SLA); sekarang "Viriya (masih dikerjakan)" untuk staf | `feat/ringkasan-tiket` | SELESAI (2eff401) |
| 12 | Mention | Mengetik @ di editor catatan internal belum memanggil daftar rekan; sekarang ketik @ → daftar rekan di posisi kursor (klik / panah + Enter, Esc tutup) | `feat/gelombang-3` | SELESAI (2114534) |
| 13 | Mention | Mention tampil dua kali (baris "Menyebut" + @Nama di teks); sekarang @Nama di teks ditandai, baris Menyebut hanya untuk yang tidak tertulis | `feat/gelombang-3` | SELESAI (bc4884f) |
| 14 | Artikel KB di balasan | Isi artikel dibuka di dalam tiket (panjang kalau artikelnya panjang); sekarang tombol Baca artikel membuka halaman artikel penuh di tab baru, `org_id` ikut supaya staf Viriya juga bisa membukanya | `feat/gelombang-3` | SELESAI (cb67092) |
| 15 | Mention | Kandidat @ = semua staf Viriya, dan yang disebut otomatis boleh membuka tiket (menembus batas tim per organisasi). Sekarang hanya orang yang sudah boleh melihat tiket (anggota tim yang memegang org — bisa dua tim —, PM proyek, CEO, superadmin), tanpa akses tambahan; divisi tiket paling atas + label tim | `feat/gelombang-3` | SELESAI |
| 16 | Ketersediaan PIC | Dialog "Alihkan tiket aktif" dengan banyak tiket lebih tinggi dari layar, tombol Simpan terpotong dan tidak bisa di-scroll. Sekarang tinggi maks 90% layar, isi di-scroll, tombol selalu terlihat | `feat/penugasan` | SELESAI |
| 17 | Ketersediaan PIC | Tombol "Alihkan tiket aktif" tidak sejajar antarbaris (lebar tombol Tandai berbeda); tombol Tandai diberi lebar tetap | `feat/penugasan` | SELESAI (4ae83ee) |
| 18 | Lempar tiket | PIC lama (Andi) tidak diberi tahu apa pun saat tiketnya dilempar ke divisi lain; sekarang lonceng "Tiket dialihkan dari Anda" (divisi tujuan, pelaku, alasan). Email tetap hanya ke PIC baru (keputusan G2) | `feat/gelombang-3` | SELESAI |
| 19 | Tampilan | Halaman baru (Tiket Saya, Ketersediaan PIC, Distribusi Tiket, Penilaian SLA; admin: Projects, Penilaian SLA, Statistik, Kontrak) beda gaya dengan halaman lama: judul lebih kecil, tanpa kartu statistik berikon, tabel polos tanpa kartu. User: samakan dengan yang lama, dikerjakan setelah uji selesai (artifact sebelum/sesudah dulu) | `feat/penugasan`, `feat/gelombang-3`, `feat/statistik-tiket`, `feat/pengingat-kontrak` | CATAT (setelah uji) |
| 20 | Topbar | Judul topbar halaman Penilaian SLA masih "Portal" | `feat/gelombang-3` | SELESAI |
