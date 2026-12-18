# SPEC — Redesign UI portal Kosalla (gaya "Lacak tiket")

Tanggal: 2026-12-18 · Branch: `feat/redesign-portal` (dari `uji/gabungan`, lokal, tidak di-push)
Sumber desain (dikunci user): canvas https://claude.ai/artifact/W1URTbP8ifkP1gASfz1TjP
— artboard "1 · Lacak tiket, customer", "1 · Lacak tiket, staf", dan 7 halaman baru
(baris "Halaman customer" dan "Halaman staf Viriya").

## 1. Maksud

Portal Kosalla sekarang memakai tampilan bawaan (teal, kartu-kartu generik, menu campur
Inggris). User memilih gaya **"Lacak tiket"**: setiap tiket dibaca sebagai perjalanan
**Diterima → Dikerjakan → Selesai**, halaman berbahasa Indonesia, tenang, dan langsung
menunjukkan apa yang perlu dilakukan. Tujuannya customer cepat tahu status tiketnya tanpa
membaca istilah internal, dan staf langsung tahu tiket mana yang paling mendesak.

**Anti-goal:** redesign tidak boleh mengubah aturan bisnis (penugasan, SLA, akses,
tiket internal, AI). Ini pergantian tampilan; data baru hanya yang dibutuhkan tampilan.

## 2. Keputusan yang sudah dikunci (user)

- Gaya beranda "1 · Lacak tiket" untuk **customer dan staf** (2026-12-16).
- Status yang ditampilkan ke customer **hanya 3**: Diterima, Dikerjakan, Selesai.
  **Tidak ada "Menunggu Anda"**. Tombol di baris tiket: **"Detail tiket"**.
- Customer **tidak melihat SLA** dalam bentuk apa pun.
- Asisten AI bernama **Sala**, wajah **Tunas** (sudah ada di kode: `SalaAvatar`).
- Tiket internal memakai aksen **ungu**, tanda **"Pelapor · <divisi>"** / nama tim tujuan.
- Tanpa subagent; uji browser lewat Claude in Chrome inline.

## 3. Bahasa visual (token)

| Token | Nilai | Dipakai |
|---|---|---|
| petrol | `#0e4a4f` | warna utama: tombol, menu aktif, jalur status |
| petrol-2 | `#e3eeee` | latar menu aktif, cincin tahap berjalan |
| ink | `#17262a` | teks utama, garis bawah judul bagian |
| muted | `#5a6b6e` | teks sekunder |
| line | `#dbe3e3` | garis/border |
| paper | `#f5f7f7` | latar halaman |
| marigold | `#e8a33d` (+ `#fdf1dc`) | penanda perhatian (angka menu, "x mnt lagi") |
| signal | `#b93a24` | lewat SLA, prioritas tinggi |
| violet | `#6d4fc2` (+ `#efeafb`) | tiket internal |

- Font **Onest** (Google Fonts, `next/font`), angka `tabular-nums`.
- Judul halaman 40px/800, judul bagian 22px/700 dengan garis bawah 2px `ink`.
- Komponen kunci **`TicketTrack`**: 3 titik + rel (Diterima / Dikerjakan / Selesai),
  tahap berjalan diberi cincin; varian `late` (merah) untuk staf; varian ungu untuk internal.

## 4. Cakupan halaman

| # | Halaman | Rute | Siapa |
|---|---|---|---|
| H1 | Kerangka portal (sidebar + topbar) | semua `/portal/*` | semua |
| H2 | Beranda customer | `/portal` | customer |
| H3 | Beranda staf | `/portal` | staf Viriya |
| H4 | Tiket saya (daftar) | `/portal/tickets` | customer |
| H5 | Detail tiket | `/portal/tickets/[id]` | customer |
| H6 | Buat tiket (Tanya Sala dulu) | `/portal/tickets/new` | customer |
| H7 | Tiket Saya | `/portal/my-tickets` | staf |
| H8 | Detail tiket staf | `/portal/tickets/[id]` | staf |
| H9 | Distribusi Tiket | `/portal/distribution` | PM |
| H10 | Tiket Internal | `/portal/internal-tickets` | staf |

Halaman portal lain (KB, profil, ketersediaan PIC, SLA, dokumen AI, topik, percakapan
asisten, kelola artikel) **tidak didesain ulang** tapi otomatis ikut font, warna, dan
kerangka baru (lihat §6.1). Halaman **Admin** (`/admin/*`) dan login **di luar cakupan**.

## 5. Aturan status 3 tahap (satu sumber)

Fungsi bersama `ticketStage(ticket)`:
- **Selesai**: status `closed`/`close`/`resolved` atau `closed_at` terisi.
- **Dikerjakan**: belum selesai dan sudah ada PIC (`assigned_to`) **atau** sudah ada balasan Viriya.
- **Diterima**: selain itu (baru masuk, menunggu PM/PIC).

Teks keterangan di bawah judul tiket (customer): siapa terakhir bergerak, mis.
"Andi membalas 25 menit lalu" / "Dibuat 12 menit lalu, menunggu engineer". Tidak menyebut SLA.

## 6. Isi per halaman

### 6.1 Kerangka (H1)
- Sidebar kiri putih 220px: logo Viriya + "Kosalla", menu, kartu pengguna di bawah.
- Label menu berbahasa Indonesia: **Beranda, Tiket saya / Tiket, Tiket Saya (staf),
  Buat tiket, Pengetahuan, Profil**, dst. Menu staf yang ada tetap (aturan tampil sama).
- Angka kecil marigold pada menu: Tiket Saya (dipegang, aktif) dan Distribusi Tiket (menunggu).
- Warna teal lama dipetakan ke skala petrol dengan menimpa variabel `--color-teal-*`
  **di dalam pembungkus portal saja** (kelas pada `PortalShell`), sehingga halaman portal yang
  tidak didesain ulang ikut serasi, sedangkan Admin tidak berubah (*keputusan Claude*).
- Logo Viriya tetap di atas sidebar, di samping tulisan "Kosalla" (*keputusan Claude*; mockup
  hanya menulis "Kosalla").
- Lonceng, tombol Tanya Sala, dan perilaku menu HP tetap.

### 6.2 Beranda customer (H2)
- "Halo, <nama depan>." + kalimat ringkas jumlah tiket berjalan.
- Kotak **"Ada kendala apa hari ini? Tanya Sala…"** (hanya bila AI nyala untuk organisasi):
  tombol "Tanya Sala" membuka panel Sala; "Langsung buat tiket" ke H6.
  Bila AI mati: kotak berisi tombol "Buat tiket" saja.
- **Tiket yang sedang berjalan**: baris per tiket = judul, nomor + keterangan, `TicketTrack`,
  tombol "Detail tiket". Link "Lihat semua tiket". Kalimat "N tiket selesai bulan ini".
- Kolom kanan: **rata-rata balasan pertama 30 hari** (dari data tiket organisasi) dan
  **"Artikel untuk produk Anda"** (3 judul KB terbit untuk produk organisasi; *keputusan Claude:
  belum ada hitungan dibaca, jadi bukan "Sering dibaca"*).

### 6.3 Beranda staf (H3)
- Sapaan sesuai jam + kalimat ringkas (jumlah menunggu balasan, yang lewat SLA).
- **Paling mendesak**: tiket aktif yang bisa dilihat staf (cakupan sama dengan daftar
  Tickets staf, yaitu tiket tim/organisasinya; *keputusan Claude*), urut: lewat SLA → sisa waktu
  giliran Viriya tersingkat → lainnya. Per baris: judul, organisasi + keterangan,
  `TicketTrack` (varian late), label SLA ("Lewat 35 mnt" / "12 mnt lagi" / "Giliran customer").
- Kolom kanan: angka (terbuka, selesai minggu ini, balasan pertama rata-rata vs target),
  dan kartu **Topik masalah** yang sudah ada.

### 6.4 Tiket saya customer (H4)
Judul + tombol "Buat tiket"; chip **Berjalan / Selesai / Semua** dengan jumlah; kotak cari
(nomor/judul); baris seperti beranda + tag proyek bila ada. Paginasi tetap.

### 6.5 Detail tiket customer (H5)
Remah roti, judul, **jalur status besar** dengan waktu/nama per tahap, percakapan
(kartu artikel KB tetap), kotak balasan, panel kanan **"Tentang tiket ini"** (produk,
proyek, ditangani, prioritas, balasan pertama) + **Artikel terkait**. Fungsi yang ada
(lampiran, persen upload, tutup tiket bila boleh) tetap.

### 6.6 Buat tiket (H6)
Langkah **1 Tanya Sala dulu · 2 Isi formulir · 3 Engineer menangani**; kotak Sala yang ada
diberi tampilan baru; formulir 2 kolom, proyek terkunci dengan ikon gembok + keterangan,
prioritas sebagai 3 tombol, saran artikel di bawah judul, lampiran dengan persen.
Alur bisnis (lanjut buat tiket, terisi dari percakapan) tidak berubah.

### 6.7 Tiket Saya staf (H7)
Tab Dipegang / Disebut; kolom **prioritas** dan **giliran SLA** per tiket; tiket internal
berlabel ungu "Internal" dengan "Tanpa SLA"; kolom kanan angka ringkas + kartu Distribusi
bila PM.

### 6.8 Detail tiket staf (H8)
Seperti sekarang (penugasan, SLA, riwayat, ringkasan AI, draf AI, catatan internal,
sisipkan KB, PDF) tapi ditata: kolom tengah percakapan + kotak balasan, kolom kanan
Penugasan → SLA giliran → Riwayat. Tidak ada fungsi yang hilang.

### 6.9 Distribusi Tiket (H9)
Kartu per tiket: prioritas + lama menunggu, judul, organisasi/proyek, kalimat penjelas
produk vs divisi proyek, dropdown divisi (opsi "Sesuai produk" seperti sekarang), tombol
Distribusikan. Bagian "Sudah didistribusikan hari ini".

### 6.10 Tiket Internal (H10)
Aksen ungu, tombol "Buat tiket ke <tim>", tab yang ada, baris dengan tanda pelapor +
divisi, `TicketTrack` ungu, kartu ringkas di bawah.

## 7. Data baru yang dibutuhkan (API)

1. `GET /api/portal/my-tickets` → tiap baris tambah `sla`: `{side:'viriya'|'customer'|'work'|null,
   minutes_left:int|null, late:bool}` dari giliran berjalan (`SlaTurnService`), `null` untuk tiket internal.
2. Endpoint beranda staf `GET /api/portal/home/staff` → daftar "paling mendesak" (maks 6,
   aturan akses tiket sama dengan daftar Tickets) + angka ringkas.
3. Endpoint beranda customer `GET /api/portal/home/customer` → tiket berjalan (maks 5) dengan
   `stage` + keterangan, jumlah selesai bulan ini, rata-rata balasan pertama 30 hari,
   3 judul KB produk organisasi.
4. Daftar tiket customer menerima `stage=berjalan|selesai` + jumlah per chip.

## 8. Batasan

- Tidak ada perubahan aturan akses; tiket internal tetap tak terlihat customer.
- Responsif: sidebar menumpuk di HP seperti sekarang; tabel/baris membungkus.
- Mode gelap tidak dalam cakupan (portal saat ini terang).
- Semua teks Bahasa Indonesia.
- Test: tiap komponen/endpoint baru punya test; suite API + web + tsc hijau.

## 9. Diserahkan ke builder

Ikon (lucide yang ada), detail jarak, animasi kecil, susunan komponen React.
