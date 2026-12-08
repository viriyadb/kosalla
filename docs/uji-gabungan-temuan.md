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
