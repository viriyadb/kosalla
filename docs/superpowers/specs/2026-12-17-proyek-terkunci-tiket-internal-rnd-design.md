# Proyek terkunci & Tiket Internal ke RND

Tanggal: 17 Desember 2026 · Branch: `feat/proyek-rnd` (dari `uji/gabungan`, kode fase 2 yang belum dirilis)
Mockup disetujui user ("oke udh cocok"): https://claude.ai/artifact/AsiFf5LeehsJsAVwPdgK5W

Dua fitur yang terpisah tetapi dikerjakan dalam satu branch karena sama-sama menyentuh alur pembuatan dan penugasan tiket fase 2 (proyek, PM, PIC otomatis).

---

## Fitur A — Proyek dikunci di form Create Ticket

### Latar belakang
Sekarang (fase 2) tiket diarahkan per tiket: tiket yang memilih proyek ber-PM aktif masuk antrean **Distribusi Tiket** PM; tiket "Tanpa proyek" atau proyek tanpa PM diarahkan ke divisi produk. Karena kolom Proyek bawaannya "Tanpa proyek", customer dari organisasi yang punya proyek bisa (sengaja atau tidak) melewati PM. User ingin tiket organisasi yang punya proyek **selalu** masuk proyek.

### Aturan (keputusan user)
1. Organisasi punya **tepat 1 proyek aktif** → kolom Proyek **terisi otomatis dan dikunci** (tidak bisa diganti), dengan keterangan "Organisasi Anda punya satu proyek, jadi tiket otomatis masuk ke proyek ini dan tidak bisa diganti." (mockup A1).
2. Organisasi punya **2 proyek aktif atau lebih** → kolom Proyek **wajib**, pilihannya hanya proyek aktif organisasi itu, **tanpa** "Tanpa proyek" (mockup A2).
3. Organisasi **tanpa proyek aktif** → tidak berubah: kolom Proyek "Tanpa proyek", tiket diarahkan by produk.
4. Penugasan setelah tiket dibuat **tidak berubah**: proyek ber-PM aktif → antrean PM; proyek tanpa PM / PM nonaktif → divisi produk (logika `TicketAssignmentService::assignOnCreate` yang ada).

### Penegakan
- **Server wajib menegakkan** aturan 1–2, bukan hanya tampilan: `POST` tiket dari organisasi yang punya proyek aktif tanpa `project_id` yang valid → 422 dengan pesan per kolom `project_id` ("Pilih proyek untuk tiket ini."). Organisasi 1 proyek: server boleh mengisi otomatis bila `project_id` kosong (keputusan Claude: **isi otomatis di server** untuk kasus 1 proyek, tolak 422 untuk kasus 2+ proyek tanpa pilihan).
- "Proyek aktif" = definisi aktif yang sudah dipakai fitur proyek fase 2 (status aktif di Admin → Projects).
- Berlaku untuk **semua jalur pembuatan tiket customer**: form Create Ticket, tiket dari Asisten AI (G4, bila branch digabung nanti), template, dan draf. Draf/template yang menyimpan `project_id` lama yang sudah tidak aktif → diperlakukan seperti kosong (aturan 1–2 berlaku lagi).
- Staf Viriya memang tidak bisa membuat tiket customer di fase 2 (form Create Ticket memblokir role `viriyastaff`), jadi tidak ada jalur "atas nama customer" yang perlu diatur.

### Di luar cakupan
- Mengubah aturan PM/distribusi, Admin → Projects, atau tiket yang sudah ada (tiket lama tanpa proyek dibiarkan).

---

## Fitur B — Tiket Internal ke tim RND

### Latar belakang
Viriya punya produk sendiri (contoh: **SATI**). Staf internal (contoh: divisi Sol&Dev) yang menemukan bug di produk Viriya perlu melaporkannya ke **tim RND**, satu tim yang mengembangkan semua produk Viriya. Sekarang Kosalla hanya untuk tiket dari customer.

### Aturan (keputusan user)
1. **Siapa membuat:** semua staf Viriya (role `viriyastaff`) dari divisi mana pun. Customer tidak bisa membuat dan **tidak pernah melihat** tiket internal (di mana pun: daftar, detail, statistik, beranda, email).
2. **Tempat:** menu baru **"Tiket Internal"** di portal staf (mockup B1), terpisah dari daftar tiket customer. Tombol **"Buat tiket ke RND"**.
3. **Form** (mockup B2): Tujuan **terkunci "Tim RND"**; **Produk Viriya** (wajib; hanya produk milik Viriya); Prioritas; Judul (wajib); Deskripsi (wajib); Lampiran (aturan ukuran sama seperti tiket biasa). **Tidak ada** tautan ke customer atau tiket asal.
4. **Penanganan:** tiket langsung masuk tim RND, **PIC dipilih otomatis** di RND dengan aturan PicPicker yang ada (paling sedikit memegang tiket, ketersediaan/cuti, Team Lead sebagai cadangan — aturan B10).
5. **Lead RND mengawasi** (mockup B3): sama seperti Team Lead divisi lain — ganti PIC, membalas, menyelesaikan tiket.
6. **Pelapor:** bisa melihat status, membalas, dan menerima notifikasi lonceng + email saat RND membalas/tiket selesai (sama seperti pelapor customer pada tiket biasa).
7. **Daftar B1:** dua tab — "Tiket yang saya buat" dan "Semua tiket internal divisi saya" (rekan satu divisi saling melihat). Tim RND melihat semua tiket internal yang ditujukan ke RND. Superadmin melihat semua.
8. **Nomor tiket:** awalan **`INT-{YYYYMMDD}-{NNNN}`** agar mudah dibedakan dari `TCK-`.

### Konfigurasi (dibuat Admin, tanpa kode khusus nama "RND")
- **Tim tujuan tiket internal** dipilih Admin dari daftar Team Groups (pengaturan satu nilai, mis. di Admin → pengaturan yang sudah ada atau halaman kecil baru). Kode tidak boleh menuliskan nama "RND".
- **Produk Viriya** = master product yang ditandai Admin sebagai **"produk internal Viriya"** (flag baru di Master Products). Pilihan produk di form B2 hanya produk bertanda ini. Divisi produk tidak dipakai untuk tiket internal (tujuan selalu tim RND yang dikonfigurasi).
- Bila tim tujuan belum diatur atau tidak aktif → tombol "Buat tiket ke RND" nonaktif dengan keterangan "Tim tujuan tiket internal belum diatur Admin."

### Perilaku lain (keputusan Claude, ikut disetujui bersama mockup)
- Tiket internal **memakai tabel tiket yang sama** dengan penanda jenis (`internal`), bukan tabel baru, supaya balasan, lampiran, riwayat, PIC, lonceng, dan email dipakai ulang. Semua kueri yang dilihat customer dan semua angka/laporan customer (dashboard, statistik, SLA customer, ringkasan CEO, ekspor PDF/Excel, topik AI G4) **mengecualikan** tiket internal.
- Tiket internal **tidak memakai SLA customer** dan tidak memicu pengingat SLA customer; status mengikuti status tiket biasa (Baru/Dikerjakan/Selesai di tampilan). Prioritas hanya untuk urutan kerja RND.
- Organisasi tiket internal = organisasi internal Viriya (organisasi milik staf; di data uji "Viriya (uji)").
- **Tidak memakai pemeriksaan kontrak/lokasi** yang dipakai tiket customer (`PortalTicketController::store` menolak bila organisasi tanpa kontrak aktif atau user tanpa lokasi) — tiket internal punya jalur simpan sendiri tanpa syarat itu.
- **"Divisi saya"** (tab B1) = Team Group tempat staf terdaftar (`team_group_user`). Staf yang tidak tergabung di divisi mana pun (mis. PM, CEO) hanya melihat tab "Tiket yang saya buat".
- **Superadmin** boleh membuat dan melihat semua tiket internal (role 1 juga staf Viriya).
- **Visibilitas staf:** aturan "staf hanya melihat tiket organisasi yang dipegang timnya" untuk tiket customer **tidak** dipakai untuk tiket internal; tiket internal dilihat oleh pelapor, rekan satu divisi pelapor, anggota tim tujuan (RND), dan superadmin. Tiket internal tidak muncul di daftar "Tickets"/"Tiket Saya" biasa, hanya di menu Tiket Internal.

### Di luar cakupan
- Tautan ke tiket/customer asal; tujuan selain RND; alur persetujuan; SLA khusus internal; laporan khusus tiket internal.

---

## Kriteria lulus
- A: organisasi 1 proyek → tiket selalu ber-proyek walau dikirim tanpa `project_id`; 2+ proyek → tanpa pilihan ditolak 422 dengan pesan di kolom Proyek; tanpa proyek → seperti sekarang. Uji browser A1/A2 sesuai mockup.
- B: staf Sol&Dev membuat tiket internal → nomor `INT-…`, masuk tim RND yang dikonfigurasi, PIC RND otomatis, pelapor dapat lonceng + email saat dibalas; Lead RND bisa ganti PIC & menyelesaikan; customer tidak bisa melihat/membuka tiket internal (uji akses langsung lewat URL/ID dan API → 404/403); angka dashboard/statistik customer tidak berubah oleh tiket internal.
- Semua test API & web hijau, typecheck bersih.

## Diserahkan ke pembuat
- Nama kolom/flag dan bentuk migrasi; letak halaman pengaturan tim tujuan; rincian tampilan selain yang ada di mockup.
