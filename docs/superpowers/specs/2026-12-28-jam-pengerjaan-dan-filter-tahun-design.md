# Jam pengerjaan tiket dan filter tahun — desain

Tanggal: 28 Des 2026. Branch: `feat/jam-pengerjaan` (dari `uji/gabungan` `4bab2a7`, lokal, tidak di-push).
Mockup yang disetujui user: `.superpowers/brainstorm/3711-1798430534/content/jam-pengerjaan-v2.html`.

Tanda di dokumen ini: **[User]** = kata atau keputusan user. **[Claude]** = keputusan Claude yang
belum dikonfirmasi user; boleh diubah user sebelum dikerjakan.

## 1. Latar dan tujuan

**[User]** Customer sering punya masalah di akhir pekan, masalahnya dikerjakan engineer saat itu
juga, lalu tiketnya baru dibuat di jam kerja hari berikutnya dan langsung ditutup karena sudah
selesai. Akibatnya Kosalla tidak tahu berapa jam engineer mengerjakan masalah itu: tiket terlihat
"ditangani 7 menit". Rata-rata pengerjaan seperti ini 3–4 jam.

Tujuan:

1. **[User]** Staf Viriya bisa mengisi di tiket berapa jam engineer mengerjakan masalahnya.
2. **[User]** Tiket yang jamnya diisi dinilai SLA-nya dari jam itu, seluruhnya sebagai waktu
   Viriya (tidak ada bagian "menunggu customer").
3. **[User]** Ada dropdown tahun (2026, 2027) untuk daftar tiket.

## 2. Bukan tujuan

- **[Claude]** PDF tiket dan laporan PDF tidak diubah (tetap "Lama penanganan" = dibuat sampai ditutup).
- **[Claude]** Statistik tiket (`TicketStatsService`, "rata-rata selesai") tidak diubah; itu lama
  tiket terbuka, bukan jam kerja.
- Kotak "Avg. Response" di daftar tiket tidak diubah. Itu rata-rata balasan pertama
  (`apps/client/src/app/portal/tickets/page.tsx:174`), bukan lama penanganan.
- **[Claude]** Tiket internal tidak punya SLA, jadi tidak punya isian jam pengerjaan.
- **[Claude]** Dropdown tahun hanya di daftar tiket staf (`/portal/tickets`), seperti mockup.
  Tiket Saya, Tiket Internal, daftar tiket customer, dan Admin Console tidak mendapat dropdown.
- Tidak mengubah cara menutup tiket dan tidak menambah "buka kembali" (keputusan user: temuan E1 dibiarkan).
- Menyamakan dua target SLA yang berbeda (lihat bagian 9) bukan bagian pekerjaan ini.

## 3. Yang tidak boleh terjadi

- Customer melihat jam pengerjaan, catatannya, atau nama pengisinya, lewat layar maupun jawaban API.
- Angka asli tiket hilang. Lama "dibuat sampai ditutup" tetap tersimpan dan tetap ditampilkan kecil.
- Penilaian SLA berubah tanpa jejak. Setiap isi, ubah, dan hapus tercatat di riwayat tiket.

## 4. Jam pengerjaan

### 4.1 Aturan

- **[Claude]** Yang boleh mengisi, mengubah, dan menghapus: sama dengan yang boleh menutup tiket,
  yaitu PIC tiket, Team Lead divisinya, dan superadmin (`TicketAssignmentService::closeRole` tidak null).
  CEO tidak bisa.
- **[User, 28 Des: "tiket di tutup gabisa deh, hanya di sebelum close tiket aj"]** Hanya bisa diisi,
  diubah, dan dihapus selama tiket masih terbuka. Setelah tiket ditutup, jam pengerjaan terkunci
  untuk semua orang, termasuk superadmin.
- **[Claude]** Selama tiket masih terbuka, jam yang diisi hanya tersimpan: SLA tetap berjalan per
  giliran, dan daftar "lewat SLA" serta pengingat tidak berubah. Jam itu baru dipakai untuk
  penilaian begitu tiket ditutup.
- Isi: lama (jam dan menit, wajib, paling sedikit 1 menit, **[Claude]** paling banyak 999 jam 59 menit),
  tanggal dikerjakan (tidak wajib, tidak boleh setelah hari ini), catatan (tidak wajib, paling banyak 500 huruf).
- **[Claude]** Jam yang diisi dihitung apa adanya. Tidak dipotong jam kerja, walau dikerjakan Sabtu atau Minggu.
- **[Claude]** Tanggal dikerjakan hanya keterangan. Tidak dipakai untuk menghitung apa pun.
- **[Claude]** Bisa dihapus selama tiket masih terbuka (untuk salah isi).

### 4.2 Data

Migrasi baru pada tabel `tickets`, semua kolom boleh kosong:

| Kolom | Jenis | Isi |
|---|---|---|
| `work_minutes` | integer tak bertanda | lama pengerjaan dalam menit |
| `work_date` | date | tanggal dikerjakan |
| `work_note` | string 500 | catatan |
| `work_by` | FK `users`, null bila user dihapus | pengisi terakhir |
| `work_at` | timestamp | waktu isi terakhir |

Riwayat: dua jenis `TicketEvent` baru, hanya tampil untuk staf (tidak masuk daftar jenis untuk
customer di `TicketHistoryService`):

- `work_hours_set`: `actor_id`, `note` = catatan, `meta` = `{minutes, previous_minutes, work_date}`.
  Judul: "Jam pengerjaan diisi: 3 jam 30 menit oleh Andi Engineer", atau bila `previous_minutes`
  ada: "Jam pengerjaan diubah: 3 jam 30 menit → 4 jam oleh Andi Engineer". Bila hanya tanggal atau
  catatan yang berubah: "Jam pengerjaan diubah: 4 jam oleh Andi Engineer". Rincian: tanggal dikerjakan dan catatan bila ada.
- `work_hours_cleared`: `meta` = `{previous_minutes}`. Judul: "Jam pengerjaan dihapus oleh Andi Engineer".

### 4.3 API

Diletakkan di grup yang sama dengan `PATCH tickets/{ticket}/close` (`routes/api.php:365`,
middleware `master_role:viriyastaff,superadmin`).

- `PUT /api/tickets/{ticket}/work-hours`, isi `{ minutes, work_date?, note? }`.
- `DELETE /api/tickets/{ticket}/work-hours`.

Jawaban gagal: 403 bila bukan PIC/Team Lead/superadmin; 422 bila tiket sudah ditutup ("Jam
pengerjaan hanya bisa diisi sebelum tiket ditutup."), tiket internal, atau isi tidak sah. Pesan berbahasa Indonesia. Simpan kolom dan catat riwayat dalam satu transaksi.
Menyimpan nilai yang sama persis (menit, tanggal, catatan) tidak membuat baris riwayat baru.

Detail tiket (`GET /api/portal/tickets/{ticket}`) untuk staf mendapat:

- `work`: `null` atau `{ minutes, date, note, by_name, at }`.
- `can_set_work_hours`: boolean (boleh mengisi dan tiket memenuhi syarat).

Untuk customer, kelima kolom `work_*` dan dua kunci di atas tidak boleh ada di jawaban mana pun
(daftar tiket, detail tiket, beranda). Ini wajib punya tes.

### 4.4 Pengaruh ke SLA dua arah (`SlaReportService`, `SlaTurnService`)

Berlaku untuk tiket yang sudah ditutup, bukan internal, dan `work_minutes` terisi.

- Tiket itu dinilai sebagai **satu giliran Viriya**: `side: "viriya"`, `minutes` = `work_minutes`
  apa adanya, `target_minutes` = target Viriya dari `SlaSetting`, `status` = `on_time` bila
  `minutes <= target_minutes`, selain itu `late`, `start` = `end` = waktu tiket ditutup, `running: false`,
  ditambah `manual: true`.
- `GET portal/tickets/{ticket}/sla`: giliran manual di urutan pertama. Giliran asli tetap dikirim
  dengan `status: "not_scored"` dan `replaced: true`, supaya layar bisa menulis "Tidak dinilai,
  digantikan jam pengerjaan". Jawaban juga mendapat `target_minutes: { viriya, customer }` (angka),
  dipakai garis pembanding di dialog; `targets` (tulisan) tetap ada.
- `GET portal/sla/assessment`: hanya giliran manual yang dihitung untuk tiket itu, masuk rentang
  bila waktu tutupnya di dalam rentang. Giliran customer tiket itu tidak dihitung. Ringkasan sisi
  Viriya mendapat angka baru `manual` = banyaknya giliran yang berasal dari jam pengerjaan.
- Daftar lewat target, kolom SLA di daftar staf, dan pengingat "Masih kami kerjakan" tidak
  berubah, karena semuanya hanya membaca tiket terbuka.

### 4.5 Pengaruh ke SLA lama (`TicketSlaService`)

Dipakai dashboard Admin per organisasi (`TicketController::adminIndex`) dan Excel (`exportReport`).

- Tiket ditutup dengan `work_minutes` terisi: `duration_ms` = `work_minutes` × 60.000. Tepat waktu
  atau lewat dinilai dari angka itu terhadap `config('sla.target_hours')`. Rata-rata dan persentase ikut.
- Baris tiket di `adminIndex` mendapat `duration_manual: true|false`.
- Excel lembar Data Tiket: satu kolom baru di paling kanan, "Durasi diisi manual", berisi "Ya" atau kosong.
- Pastikan semua query yang memberi tiket ke layanan ini ikut mengambil `work_minutes`.

### 4.6 Layar (mengikuti mockup v2)

Detail tiket staf:

- Tiket masih terbuka, kotak pertama kartu Ringkasan ("Terbuka"): nilai seperti sekarang. Belum
  diisi dan boleh mengisi: di bawahnya "Dikerjakan di luar tiket?" dan tombol teks "Isi jam
  pengerjaan". Sudah diisi: di bawahnya "Jam pengerjaan: 3 jam 30 menit, dipakai setelah tiket
  ditutup." dan, bila boleh, tombol teks "Ubah". Kartu "SLA tiket ini" tidak berubah selama tiket terbuka.
- Tiket sudah ditutup, kotak "Ditangani" (`TicketFacts.tsx`, `lib/ticket-facts.ts`), tanpa tombol apa pun:
  - Jam pengerjaan terisi: "3 jam 30 menit · diisi manual", di bawahnya "Tercatat di tiket: 7 menit."
  - Tidak terisi: persis seperti sekarang.
- Customer: kotak pertama persis seperti sekarang, terbuka maupun tertutup.
- Dialog "Jam pengerjaan": keterangan "Berapa lama engineer mengerjakan masalah ini. Hanya terlihat
  oleh staf Viriya."; tombol cepat 30 menit, 1 jam, 2 jam, 3 jam, 4 jam; isian jam dan menit;
  tanggal dikerjakan; catatan; garis pembanding terhadap target Viriya dengan tulisan "Tepat waktu"
  atau "Lewat target"; tombol "Batal" dan "Simpan jam pengerjaan". Saat mengubah, ada tombol teks
  "Hapus jam pengerjaan" yang meminta penegasan di dalam dialog yang sama (bukan dialog bawaan browser).
- Kartu "SLA tiket ini" (`TicketSlaCard.tsx`): baris "Jam pengerjaan" dengan tanggal dikerjakan
  (bila ada), lama, nama pengisi, dan "Tepat waktu" atau "Lewat target". Baris giliran asli
  bertuliskan "Tidak dinilai, digantikan jam pengerjaan".
- Riwayat tiket: baris baru sesuai 4.2.
- Setelah simpan atau hapus, kartu Ringkasan, kartu SLA, dan riwayat dimuat ulang tanpa memuat ulang halaman.

Penilaian SLA (`/portal/sla`): di kolom Viriya tiap organisasi, bila `manual > 0`, tulisan kecil
"N dari jam pengerjaan". **[Claude]** Ini supaya superadmin dan CEO tahu berapa penilaian yang
berasal dari isian sendiri, karena pengisinya adalah pihak yang dinilai.

Dashboard Admin per organisasi: lama dan status SLA mengikuti 4.5; baris yang `duration_manual`
diberi keterangan kecil "diisi manual".

## 5. Filter tahun

### 5.1 API

`GET /api/portal/tickets` menerima `year` (bilangan bulat 2000–2100; selain itu 422).

- Menyaring `created_at` dalam tahun itu menurut waktu Jakarta (1 Jan 00.00 WIB sampai sebelum 1 Jan tahun berikutnya).
- Diterapkan sebelum hitungan tahap (`stage_counts`), jadi hitungan itu ikut tahun.
- Jawaban mendapat `years`: daftar tahun, menurun, dari tahun tiket tertua yang boleh dilihat
  pemakai itu sampai tahun berjalan (WIB). Tahun berjalan selalu ada walau belum punya tiket.
  **[Claude]** Jadi 2027 muncul sendiri mulai 1 Jan 2027; sebelum itu belum ada pilihannya.
  Daftar ini mengikuti organisasi yang dipilih staf (`org_id`), tetapi tidak terpengaruh filter lain.

Parameter ini berlaku untuk siapa pun yang memanggil endpoint itu, tetapi layar customer tidak memakainya.

### 5.2 Layar daftar tiket staf (`apps/client/src/app/portal/tickets/page.tsx`)

- Pilihan "Tahun" di samping pilihan organisasi: "Semua tahun" lalu tahun dari `years`.
- Mengganti tahun: daftar kembali ke halaman 1; angka Open, Closed, Avg. Response, dan hitungan
  tab All/Open/Closed ikut tahun (pengambilan angka memakai `year` yang sama).
- **[Claude, menunggu jawaban user]** Bawaan: "Semua tahun". Alasannya di bagian 9 nomor 2.

## 6. Tes

API (PHPUnit, ditulis sebelum kodenya):

- Isi jam: PIC, Team Lead, superadmin berhasil pada tiket terbuka; staf lain, CEO, customer ditolak; tiket tertutup dan tiket internal 422 (isi, ubah, maupun hapus); batas nilai; tanggal masa depan ditolak.
- Riwayat: isi, ubah (memuat nilai lama), hapus; nilai sama tidak membuat baris baru; customer tidak melihat baris itu.
- Customer: `work_*`, `work`, `can_set_work_hours` tidak ada di daftar, detail, dan beranda.
- SLA dua arah: tiket ber-jam manual menjadi satu giliran Viriya; tepat di target = tepat waktu, satu menit di atas = lewat; giliran customer tidak dihitung; angka `manual`; jam akhir pekan tidak dipotong jam kerja; tiket terbuka belum memakai jam itu sampai ditutup.
- SLA lama: `forTicket` dan `summary` memakai jam manual; `duration_manual`; kolom Excel.
- Tahun: batas 31 Des 23.59 WIB dan 1 Jan 00.00 WIB; `years`; `stage_counts` ikut tahun; nilai tidak sah 422; cakupan organisasi staf tetap berlaku.

Web (Vitest): kotak "Ditangani" dalam empat keadaan; dialog (tombol cepat, pembanding target, validasi, simpan, hapus); kartu SLA dengan giliran manual; pilihan tahun mengirim `year` dan mengembalikan halaman ke 1.

Sebelum dinyatakan selesai: seluruh tes API dan web, `tsc`, build web, lalu dicoba di browser sebagai PIC, staf lain, dan customer.

## 7. Rilis

Satu migrasi baru (kolom `work_*`). Tidak ada variabel `.env` baru. Dikerjakan di branch sendiri
supaya bisa ikut rilis 30 Des atau menyusul; keputusan itu di user.

## 8. Yang diserahkan ke pembangun

Nama kelas dan berkas baru, tempat tepat menyembunyikan kolom `work_*` dari customer (asal tesnya
lulus), bentuk komponen dialog, dan cara memuat ulang kartu setelah simpan.

## 9. Catatan kritis untuk user

1. **Pengisi adalah pihak yang dinilai.** Jam pengerjaan diisi sendiri oleh engineer atau Team
   Lead, dan angka itu yang menentukan lulus tidaknya SLA. Penjagaannya hanya jejak di riwayat,
   tulisan "diisi manual", dan angka "N dari jam pengerjaan" di Penilaian SLA.
2. **Bawaan dropdown tahun.** Bila bawaannya tahun berjalan, pada 1 Jan 2027 tiket 2026 yang masih
   terbuka hilang dari tampilan awal dan dari angka Open Tickets. Karena itu diusulkan bawaan "Semua tahun".
3. **Dua target SLA yang berbeda sudah ada sebelum pekerjaan ini.** Penilaian SLA memakai target
   dari pengaturan Admin (di data lokal 8 jam kerja), sedangkan dashboard Admin dan Excel memakai
   `SLA_TARGET_HOURS` (bawaan 4 jam, `config/sla.php:11`). Jam pengerjaan 5 jam akan "Tepat waktu"
   di Penilaian SLA tetapi "Lewat SLA" di dashboard Admin dan Excel. Tidak diperbaiki di sini.
5. **Salah isi tidak bisa dibetulkan setelah tiket ditutup.** Tombol "Tutup tiket" bekerja sekali
   klik dan tiket tertutup tidak bisa dibuka lagi (temuan E1, dibiarkan). Jadi kalau jam lupa diisi
   atau salah ketik lalu tiket ditutup, angka SLA tiket itu tidak bisa diperbaiki lewat layar.
   Usul Claude (superadmin tetap boleh membetulkan setelah ditutup) ditolak user 28 Des:
   "gausah deh". Tetap terkunci penuh; risikonya diterima.
4. **Jam pengerjaan dibandingkan dengan target balasan.** Target Viriya di SLA dua arah aslinya
   target lama menunggu balasan, bukan target lama mengerjakan. Sesuai permintaan, jam pengerjaan
   dinilai terhadap target yang sama.
