# Export tiket ke PDF (fitur 6, fase 2) — desain

Status: keputusan dikunci user (brief 2026-12-07). Bagian bertanda *(keputusan Claude)* diputuskan saat menulis spec, belum ditanyakan.
Mockup acuan: `docs/kosalla-fase-2/prototipe/12-mockup-gelombang-1.html` di checkout utama, layar "6 Export tiket ke PDF" (id `f22`).

## Kenapa

Sekarang hanya Admin yang bisa export, berupa Excel report per organisasi dari Dashboard. Belum ada PDF tiket, dan staf Viriya tidak bisa export apa pun. Staf butuh dokumen rapi untuk dikirim atau diarsipkan: report daftar tiket satu organisasi, dan satu tiket lengkap dengan percakapannya.

## Tujuan

- Superadmin dan staf Viriya (viriyastaff) bisa mengunduh dua jenis PDF:
  1. **PDF report**: daftar tiket satu organisasi, dengan filter rentang tanggal dan status.
  2. **PDF satu tiket**: data tiket, deskripsi, seluruh percakapan, dan daftar lampiran.
- Customer (custstaff) tidak melihat tombol apa pun, dan endpoint menolak mereka.
- Tidak ada data organisasi lain atau catatan internal yang bocor tanpa sengaja.

## Bukan tujuan

- SLA dalam bentuk apa pun (user: "gausah ada sla"). Tidak ada target, persentase, atau status SLA di kedua PDF.
- Mengubah Excel report Admin. Tetap persis seperti sekarang.
- Riwayat tiket (fitur 11) belum ada, jadi tidak ikut. Ditambah nanti kalau fitur 11 masuk *(keputusan Claude)*.
- Gambar lampiran atau gambar di dalam pesan. Lampiran hanya ditulis nama dan ukurannya.
- Mencatat siapa mengekspor apa (masih "belum diputuskan" di mockup).
- Membuka Excel untuk staf Viriya (masih "belum diputuskan" di mockup).

## Gagal kalau (anti-goal)

- Catatan internal (isi atau lampirannya) muncul di PDF yang kotak "Sertakan catatan internal"-nya tidak dicentang.
- PDF yang memuat catatan internal tidak bertanda INTERNAL di setiap halaman, atau nama filenya tidak berakhiran `-internal`.
- Staf yang timnya hanya di-attach ke organisasi A bisa mengunduh report atau tiket organisasi B.
- Customer bisa mengunduh PDF mana pun lewat URL langsung.
- Report lebih dari 500 tiket tetap dibuat (memori dan waktu server).
- Ada kata atau angka SLA di PDF.

## Kondisi kode sekarang (fakta, dicek 2026-12-07)

- Excel: `GET admin/organizations/{organization}/tickets/export` → `TicketController::exportReport` + `App\Exports\TicketReportExport`, hanya superadmin (grup `admin`, `master_role:superadmin`). Filter `from`/`to` (`whereDate` pada `created_at`, UTC) dan `status` persis (`open,in_progress,resolved,closed`). FE: `exportOrgTickets` di `apps/client/src/lib/dashboard.ts`, tombol "Export Excel" di `components/admin/DashboardOverview.tsx` (filter Dari/Sampai/Status di bar yang sama).
- DomPDF (`barryvdh/laravel-dompdf`, dompdf 3.1) dipakai `PortalKbController::exportPdf` + `resources/views/pdf/kb-article.blade.php` (header/footer `position: fixed`, nomor halaman `counter(page)`/`counter(pages)`, `isRemoteEnabled=false`, `isPhpEnabled=false`, font DejaVu Sans). Sanitizer HTML: `App\Support\HtmlSanitizer::clean()`.
- Aturan lihat tiket staf (`PortalTicketController`):
  - superadmin (role 1): semua organisasi.
  - viriyastaff (role 2): kalau punya tim aktif (`team_group_user.is_active = true`), hanya organisasi yang meng-attach tim itu (`organization_team_groups`). Tanpa tim aktif → tidak dibatasi (fallback lihat semua). Berlaku di `index` (daftar) dan `show` (detail, 403 kalau di luar).
  - custstaff (role 3): hanya organisasinya sendiri.
- Catatan internal = `ticket_comments.is_internal = true`. Lampiran pesan = `ticket_attachments.ticket_comment_id`; lampiran tiket = `ticket_comment_id IS NULL`.
- Tiket: `status` (open, in_progress, resolved, closed; data lama bisa `close`), `priority`, `closed_at`, `closed_by`, `team_group_id` (divisi), `assigned_to` (PIC/handler), `location → branch`, `inventory_item` (produk).
- Zona waktu aplikasi UTC. Belum ada CORS `exposed_headers`, jadi FE tidak bisa membaca `Content-Disposition` dari API lintas domain.
- FE: daftar tiket portal `app/portal/tickets/page.tsx` (staf bisa pilih organisasi; superadmin hanya organisasinya sendiri), detail `app/portal/tickets/[id]/page.tsx` (sudah memuat `/auth/me` dan punya `isInternal(me)`). `downloadWithAuth` di `lib/api.ts` hanya melempar `Download gagal: <status>` tanpa pesan server.

## API

Dua rute baru di grup `master_role:viriyastaff,superadmin` (custstaff → 403 dari middleware). Satu controller baru `TicketPdfController`, logika di `App\Services\TicketPdfService`, aturan lihat di `App\Services\TicketVisibilityService`.

### Aturan lihat (`TicketVisibilityService`)

- `visibleOrganizationIds(User $user): ?Collection` → `null` artinya tidak dibatasi. Superadmin → `null`. Viriyastaff dengan tim aktif → id organisasi yang meng-attach timnya. Viriyastaff tanpa tim aktif → `null` (sama dengan aturan sekarang). Peran lain → hanya `organization_id` miliknya (tidak terpakai di fitur ini karena middleware sudah menolak).
- `canSeeOrganization(User $user, int $orgId): bool`.
- `PortalTicketController` tidak diubah *(keputusan Claude: ruang ubah sekecil mungkin; service menyalin aturan yang sama dan diuji dengan kasus yang sama. Menyatukan keduanya bisa jadi tugas susulan.)*

### `GET /api/tickets/report-pdf`

- Query: `organization_id` (wajib, bilangan bulat), `from`, `to` (opsional, `Y-m-d`, `to` ≥ `from`), `status` (opsional: `open`, `in_progress`, `resolved`, `closed`).
- Pesan validasi berbahasa Indonesia (`422`).
- Organisasi tidak ada (atau terhapus) → `404` `{ message: "Organisasi tidak ditemukan." }`.
- Organisasi di luar jangkauan staf → `403` `{ message: "Anda tidak punya akses ke organisasi ini." }`.
- Tanggal dibaca sebagai tanggal **WIB**: `created_at >= from 00.00 WIB` dan `created_at < (to + 1 hari) 00.00 WIB` *(keputusan Claude: user berada di WIB; Excel memakai tanggal UTC, perbedaan ini tidak mengubah Excel)*.
- Status `closed` juga menangkap status lama `close` *(keputusan Claude, sama dengan ruling fitur 7)*. Status lain dicocokkan persis, sama dengan Excel.
- **Batas 500 tiket.** Hitung dulu; kalau lebih dari 500 → `422` `{ message: "Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal." }`. Untuk superadmin kalimat terakhir menjadi `Persempit rentang tanggal, atau unduh Excel.` Angka memakai titik ribuan (`1.234`).
- Sukses → `application/pdf`, `Content-Disposition: attachment; filename="report-tiket-<slug-org>-<rentang>.pdf"`, dengan `<rentang>` = `semua` (tanpa tanggal), atau `<from|awal>-<to|kini>` dalam `Ymd`. Slug kosong → `org-<id>`.
- Report **tidak** memuat isi pesan, jadi tidak ada pilihan catatan internal.

### `GET /api/tickets/{ticket}/pdf`

- Query: `internal` (opsional, boolean; `1`/`true` = sertakan catatan internal).
- Tiket di luar jangkauan staf → `403` `{ message: "Anda tidak punya akses ke tiket ini." }`. Tiket tidak ada → `404` bawaan.
- Tanpa `internal`: komentar `is_internal = true` **dan lampirannya** tidak diambil sama sekali dari database.
- Dengan `internal`: semua komentar ikut; catatan internal diberi label "Catatan internal".
- Sukses → `application/pdf`, filename `<ticket_number>.pdf` atau `<ticket_number>-internal.pdf` (karakter selain huruf, angka, titik, minus, garis bawah diganti `-`).

### CORS

- `config/cors.php` → `exposed_headers` = `['Content-Disposition']` supaya FE bisa memakai nama file dari server. FE tetap punya nama cadangan kalau header tidak terbaca *(keputusan Claude)*.

## Isi PDF

Kertas A4 portrait, font DejaVu Sans, tanpa gambar, tanpa sumber eksternal (`isRemoteEnabled=false`, `isPhpEnabled=false`). Semua waktu dalam WIB (`Asia/Jakarta`), bulan singkatan Indonesia (`Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des`).

### Kepala dan kaki (setiap halaman)

- Kepala: `KOSALLA` dan `Viriya · Ticketing & KMS` di kiri; judul (`Report Tiket` / `Detail Tiket`) dan subjudul (rentang / nomor tiket) di kanan.
- Kalau internal: tanda `INTERNAL · JANGAN DIKIRIM KE CUSTOMER` di kepala, setiap halaman.
- Kaki: `Dicetak oleh <nama> (Viriya) · 7 Des 2026 10.40 WIB` (+ ` · INTERNAL` kalau internal) di kiri, `Halaman X dari Y` di kanan.

### PDF report

1. Data: Organisasi, Rentang (`1 Nov 2026 – 30 Nov 2026`, `Sejak 1 Nov 2026`, `Sampai 30 Nov 2026`, atau `Semua tanggal`), Status (`Semua`, `Open`, `In Progress`, `Resolved`, `Closed`), Dicetak oleh.
2. Ringkasan: Total tiket, Open (semua yang belum closed), Closed, Rata-rata selesai (rata-rata `closed_at − created_at` dari tiket closed yang punya `closed_at`; `—` kalau tidak ada). Tanpa SLA.
3. Tabel, urut dari tiket paling lama: No. tiket, Subjek, Status, Prioritas, Dibuat (`05/11/26 09.00`), Ditutup (atau `—`), Durasi (`2 hari 3 jam`, `3 jam 10 mnt`, `45 mnt`, atau `—`), Pembuat.
4. Kosong → satu baris "Tidak ada tiket dengan filter ini." (PDF tetap dibuat) *(keputusan Claude)*.

### PDF satu tiket

1. Data: Subjek, Status, Organisasi, Lokasi (`Cabang · Lokasi` kalau ada cabang), Produk, Kategori, Prioritas, Dibuat (`21/11/2026 09.14 · nama`), Ditutup (`waktu · nama` atau `Belum ditutup`), Lama penanganan (closed) atau Terbuka (belum closed, dihitung sampai saat cetak), Divisi · PIC (`—` kalau kosong).
2. Deskripsi tiket (HTML dibersihkan `HtmlSanitizer::clean`, gambar diganti teks `[gambar]` *(keputusan Claude)*), lalu "Lampiran tiket" (nama dan ukuran) kalau ada.
3. "Percakapan · N pesan" (+ `, termasuk catatan internal` kalau internal), urut dari pesan pertama. Tiap pesan: nama, (Customer / Viriya), waktu, label "Catatan internal" kalau internal, isi (dibersihkan, gambar → `[gambar]`), lalu `Lampiran: nama (ukuran)`.
4. Ukuran file: `512 B`, `310 KB`, `2,4 MB` (1 KB = 1024 B, satu desimal dengan koma untuk MB ke atas).
5. Akun yang sudah dihapus → `Pengguna #<id>`.

## FE

Semua teks Indonesia, kalimat pendek.

- `lib/ticket-pdf.ts`: membangun URL dua endpoint, rentang cepat (30 hari, Bulan lalu, Tahun ini, Semua; dihitung dari tanggal hari ini di WIB), membaca nama file dari `Content-Disposition`, dan `downloadPdf(url, namaCadangan)` yang menampilkan pesan server kalau ditolak (`422`/`403`), atau "Gagal membuat PDF. Coba lagi." kalau tidak ada pesan.
- **Detail tiket** (`portal/tickets/[id]`): untuk superadmin dan staf saja, di kepala halaman: kotak centang **Sertakan catatan internal** + tombol **Unduh PDF**. Saat dicentang, muncul petunjuk "PDF diberi tanda INTERNAL. Jangan kirim ke customer." Customer tidak melihat apa pun.
- **Daftar tiket portal** (`portal/tickets`): untuk superadmin dan staf saja, tombol **Unduh PDF** membuka dialog **Report tiket (PDF)**: Organisasi (pilihan dari daftar; kalau daftar kosong, organisasi aktif), Rentang cepat, Dari/Sampai, Status (Semua/Open/Closed), catatan "Maksimal 500 tiket per file.", tombol **Unduh PDF**. Organisasi wajib dipilih. Tanggal Dari setelah Sampai → pesan dan tombol mati.
- **Dashboard Admin**: tombol **Export PDF** di sebelah **Export Excel**, memakai filter Dari/Sampai/Status yang sama. Pesan penolakan (lewat 500) tampil di kotak pesan yang sudah ada.
- Tombol menampilkan "Menyiapkan…" selama proses.

## Diserahkan ke builder

- Struktur Blade (satu layout bersama atau dua view), nama method service.
- Bentuk komponen FE, asal perilaku di atas punya test.

## Test

- API (PHPUnit, `ApiTestCase`): akses per peran (customer 403, staf tanpa tim, staf dengan tim di dalam/luar jangkauan, superadmin), validasi, 404, batas 500 (pesan staf vs superadmin), filter tanggal WIB dan status, isi data view (memakai `View::composer` untuk menangkap data yang dipakai controller lalu merender HTML-nya), catatan internal tidak bocor (isi dan lampiran), tanda INTERNAL dan nama file `-internal`, tidak ada kata "SLA", format waktu/ukuran/durasi.
- WEB (Vitest): `lib/ticket-pdf.ts` (URL, rentang cepat, nama file, pesan error), komponen tombol PDF tiket dan dialog report (Testing Library).
