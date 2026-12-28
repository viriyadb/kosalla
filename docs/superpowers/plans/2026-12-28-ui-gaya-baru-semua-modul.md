# Gaya baru untuk semua modul Kosalla: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua halaman portal, Admin Console, dan halaman masuk memakai satu gaya (petrol, Onest, judul 40 px, daftar bergaris, bahasa Indonesia) tanpa mengubah perilaku.

**Architecture:** Perubahan hanya di `apps/client`. Warna dan huruf berasal dari kelas `.portal-theme` yang dipasang juga di kerangka Admin. Dua komponen judul (`PageTitle` portal, `PageHead` Admin) berbagi tampilan. Halaman data Admin memakai satu komponen panel samping (`SlideOver`). Tiap halaman dirombak dengan memindahkan elemen yang ada; logika data, pemanggilan API, dan izin tidak disentuh.

**Tech Stack:** Next.js 16, React 19, Tailwind v4, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-28-ui-gaya-baru-semua-modul-design.md`. Acuan visual: artifact https://claude.ai/artifact/HYqWUpUSpJawHEKeFti2Nw.

## Global Constraints
- Branch `feat/ui-rapikan` di worktree `.worktrees/uji-gabungan`. Tanpa push. `kosalla-api` hanya disentuh Task 3; database tidak diubah (tanpa migrasi).
- Tidak ada perubahan API selain Task 3 (kolom `sla` dan `pic_name` untuk staf). Nilai yang dikirim ke API tetap.
- Customer tidak boleh melihat SLA, "Menunggu Anda", catatan internal, atau jam pengerjaan.
- Tidak ada aksi yang hilang: tiap tugas mendaftar tombol/aksi halaman sebelum dirombak dan membuktikan semuanya masih ada lewat test.
- Teks baru berbahasa Indonesia, kalimat biasa, tanpa huruf kapital semua.
- TDD, satu commit per tugas (atau per halaman bila tugas memuat beberapa halaman). Commit tanpa atribusi Claude/Anthropic. `page.tsx` di `src/app/portal/tickets/**` ber-CRLF.
- Test: `NODE_OPTIONS=--no-experimental-webstorage pnpm exec vitest run <path>` dari `apps/client`; `pnpm exec tsc --noEmit -p .`. Suite penuh sekali di akhir tiap tugas.
- Sasaran sentuh minimal 44 px; teks kecil minimal kontras 4,5:1 (pakai `--k-muted` #5a6b6e, bukan slate-400/300).

## Review Focus
1. Halaman dibuka di lebar 390 px: tidak ada gulir ke samping, menu samping tidak menutupi isi.
2. Daftar kosong, gagal dimuat, dan sedang memuat: tiap halaman yang dirombak tetap punya ketiga keadaan itu dengan teks Indonesia.
3. Pengguna tanpa izin (bukan PIC, bukan Team Lead, customer): tombol yang dulu tersembunyi tetap tersembunyi setelah dipindah.
4. Panel samping Admin: Escape, klik latar, dan tombol tutup menutup panel; isian yang gagal disimpan tidak hilang; fokus kembali ke tombol pembuka.
5. `prefers-reduced-motion`: halaman masuk tanpa animasi tetap utuh dan terbaca.

## Urutan kerja (user 28 Des: ingin deploy fase 2 besok, 29 Des)
Nomor tugas tetap; urutan pengerjaan: 3, 4, 5 (tiket staf, dipakai tiap hari) → 13 (halaman masuk) → 1 (tema Admin) → 2, 6, 7 → 8 sampai 12 (halaman data Admin). Yang selesai dan sudah dilihat di browser ikut rilis; sisanya menyusul sebagai rilis tampilan saja.

---

### Task 1: Tema dan istilah Admin Console
**Files:** Modify `src/components/admin/AdminShell.tsx`, `src/components/admin/admin-modules.tsx`, `src/components/admin/ui.tsx`, `src/app/admin/layout.tsx`; Test `src/components/admin/AdminShell.test.tsx` (baru), `src/components/admin/ui.test.tsx` (baru).
**Interfaces — Produces:** `PageHead({ title, subtitle?, action?, icon? })` (ikon diterima tetapi tidak digambar; `action` = simpul React di kanan judul); `adminPrimaryBtn`, `adminGhostBtn`, `adminInput` tetap bernama sama dengan tampilan baru (rounded 10 px, tinggi 44 px).
- [ ] Test gagal dulu: pembungkus AdminShell punya kelas `portal-theme`; menu memuat "Ringkasan", "Data customer", "Tim internal", "Pengguna", "Organisasi", "Cabang", "Lokasi", "Produk organisasi", "Katalog produk", "Kontrak", "Pengumuman", "Engineer", "Grup tim", "Anggota tim", "Tim organisasi", "Proyek" dan TIDAK memuat "Users", "External Setup", "Logout"; tombol "Keluar" ada; menu aktif ber-`aria-current="page"`; `PageHead` merender h1 berkelas `text-[40px]` dan `action`.
- [ ] Pasang `portal-theme` + variabel huruf Onest (cara yang sama dengan `PortalShell.tsx:214`) di pembungkus AdminShell; menu samping berlatar `var(--k-petrol)` dengan teks putih, butir aktif putih berteks petrol; ganti istilah sesuai SPEC; "Loading..." → "Memuat…"; `titleFromPath` mengembalikan istilah baru.
- [ ] Jalankan test + suite penuh + tsc; commit `feat(web): Admin Console memakai warna, huruf, dan istilah yang sama dengan portal`.

### Task 2: Satu komponen judul halaman portal
**Files:** Create `src/components/portal/PageTitle.tsx` + test; Modify halaman portal yang judulnya belum 40 px atau tanpa judul: `components/ai/AiDocumentsPanel.tsx`, `components/assistant/AssistantConversationsPanel.tsx`, `components/ai-topics/AiTopicsPanel.tsx`, `components/portal/SlaOverview.tsx`, `app/portal/internal-tickets/new/page.tsx`, `components/portal/AvailabilityBoard.tsx`, serta halaman yang judul 40 px-nya ditulis tangan (Pengetahuan, Profil dari tugas kecil 6).
**Interfaces — Produces:** `PageTitle({ title: string, subtitle?: React.ReactNode, action?: React.ReactNode, breadcrumb?: { label: string; href?: string }[] })`.
- [ ] Test gagal dulu: `PageTitle` merender h1 dengan kelas baku, subtitle, action, dan remah roti sebagai `nav aria-label="Remah roti"`; tiap panel di atas merender tepat satu h1 berkelas `text-[40px]`.
- [ ] Panel yang dipakai portal DAN Admin (Dokumen AI, Percakapan Asisten, Topik masalah, Penilaian SLA) tetap satu komponen; judulnya memakai `PageTitle` (tampilan sama di kedua tempat).
- [ ] Halaman SLA tanpa akses: berhenti memutar dan hanya menampilkan pesan "Anda tidak punya akses ke halaman ini." (audit: `SlaOverview.tsx:69,112,120,124`).
- [ ] Commit `feat(web): satu pola judul untuk halaman portal`.

### Task 3: Daftar tiket staf gaya baru (dengan sisa SLA dan PIC)
**Files:** Modify `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php` (`index`), Test `kosalla-api/tests/Feature/Portal/PortalTicketControllerTest.php`; Create `apps/client/src/components/portal/tickets/StaffTicketList.tsx` + test; Modify `apps/client/src/app/portal/tickets/page.tsx` (CRLF; cabang staf merender komponen baru), `page.test.tsx`.
**Interfaces — Consumes:** `SlaReportService::runningTurns(iterable $tickets): array<int, array{side,minutes_left,late}>` (sudah ada), `TicketTrack`, `slaLabel` + `SLA_TONE_CLS` (`lib/sla-label.ts`), `activityNote` (`lib/portal-home.ts`). **Produces:** baris daftar untuk staf membawa `sla: RunningSla | null` dan `pic_name: string | null`.
- [ ] API, test gagal dulu: staf (peran 2) dan superadmin menerima `sla` (null untuk tiket tertutup; `late=true` + `minutes_left` negatif untuk tiket yang lewat target) dan `pic_name`; customer (peran 3) TIDAK menerima kunci `sla` maupun `pic_name` di baris mana pun. Hitung satu kali per halaman (bukan per baris): `runningTurns($items)`; nama PIC lewat satu query `whereIn`.
- [ ] Daftar aksi web yang harus tetap ada: pilih organisasi, pilih tahun (`aria-label="Tahun"`), cari, saring tahap, jumlah per halaman (10/25/50/100, bawaan 25), Sebelumnya/Berikutnya + rentang "1–25 dari N tiket", Unduh PDF, Muat ulang, buka detail tiket, perlindungan jawaban terlambat (`statsSeqRef`/`listSeqRef`), tanda "–" saat angka gagal dimuat.
- [ ] Web, test gagal dulu: tombol tahap "Semua N / Berjalan N / Selesai N" dari `stage_counts` dan mengirim `stage=`; baris menampilkan judul, nomor, organisasi, "PIC: nama" atau "Belum ada PIC", pelacak (merah bila lewat SLA), dan label `slaLabel(row.sla)`; baris tiket selesai tidak menampilkan label SLA; kalimat ringkas memuat jumlah berjalan; tidak ada elemen `table`; test lama (tahun, halaman, angka gagal) tetap hijau setelah disesuaikan.
- [ ] Tampilan sesuai papan "Daftar tiket staf".
- [ ] Commit API `feat(api): daftar tiket staf membawa sisa SLA dan nama PIC`, lalu web `feat(web): daftar tiket staf gaya baru`.

### Task 4: Detail tiket, susunan baru (staf dan customer)
**Files:** Modify `src/app/portal/tickets/[id]/page.tsx` (CRLF) + test di folder itu.
- [ ] Daftar aksi yang harus tetap ada (staf): balas, catatan internal, draf AI, lampiran, sisipkan artikel, tutup tiket, unduh PDF, ganti PIC, tahan/lanjut SLA bila ada, isi/ubah/hapus jam pengerjaan, riwayat. (customer): balas, lampiran, Tanya Sala bila ada.
- [ ] Test gagal dulu: dalam urutan dokumen, bagian "Percakapan" muncul sebelum kotak balas (bandingkan posisi dengan `compareDocumentPosition`), untuk staf dan customer; kepala halaman staf punya h1 `text-[40px]`, lencana status, dan `TicketTrack` ukuran `lg`; tiket tertutup tidak punya kotak balas.
- [ ] Pindahkan blok, jangan menulis ulang logikanya.
- [ ] Commit `feat(web): detail tiket menampilkan percakapan di atas kotak balas`.

### Task 5: Detail tiket, kolom "Tentang tiket ini"
**Files:** Modify `src/app/portal/tickets/[id]/page.tsx`, `src/components/portal/TicketFacts.tsx`, `src/components/portal/ticket/CustomerTicketAside.tsx`, `src/components/portal/TicketSlaCard.tsx` + test.
- [ ] Test gagal dulu: staf melihat daftar keterangan (`dl`) berisi Organisasi, Produk, PIC, Prioritas, Balasan pertama + kartu SLA + kotak jam pengerjaan di kolom kanan; customer melihat Nomor tiket, Produk, Prioritas, Ditangani oleh, Lampiran dan TIDAK melihat teks "SLA", "jam pengerjaan", "Catatan internal"; "286j 59m" diganti satuan hari ("11 hari 22 jam").
- [ ] Commit `feat(web): keterangan tiket di kolom kanan`.

### Task 6: Pengetahuan customer dan halaman artikel
**Files:** Modify `src/app/portal/tutorial/page.tsx`, `src/app/portal/tutorial/[slug]/page.tsx` + test.
- [ ] Test gagal dulu: daftar artikel bergaris dengan tombol "Baca"; saringan produk sebagai tombol bulat; kotak "Belum menemukan jawabannya?" dengan tautan "Buat tiket" (dan "Tanya Sala" hanya bila asisten menyala untuk organisasi itu); halaman artikel: h1 40 px, kolom baca `max-w-[680px]`, "Unduh PDF", ajakan di akhir.
- [ ] Commit `feat(web): Pengetahuan customer gaya baru`.

### Task 7: Pengetahuan staf dan Profil
**Files:** Modify `src/app/portal/manage/tutorial/page.tsx`, `src/app/portal/profile/page.tsx` + test.
- [ ] Test gagal dulu: daftar artikel staf bergaris dengan lencana status dan tombol baris ("Ubah"/"Tinjau"/"Lanjutkan"/"Perbaiki" sesuai status dan izin yang sudah ada); tombol "Tulis artikel" hanya untuk yang berizin; Profil dua bagian "Data akun" (`dl`) dan "Kata sandi".
- [ ] Commit `feat(web): Pengetahuan staf dan Profil gaya baru`.

### Task 8: Panel samping Admin + halaman Pengguna
**Files:** Create `src/components/admin/SlideOver.tsx` + test; Modify `src/app/admin/users/page.tsx` + test (baru).
**Interfaces — Produces:** `SlideOver({ open: boolean, title: string, onClose: () => void, children, footer? })`.
- [ ] Test gagal dulu (`SlideOver`): `role="dialog"`, `aria-modal`, judul terhubung, Escape/klik latar/tombol "Tutup panel" memanggil `onClose`, fokus masuk ke panel saat dibuka dan kembali ke pembuka saat ditutup.
- [ ] Test gagal dulu (Pengguna): saat halaman dibuka formulir TIDAK tampil dan daftar tampil; "Tambah pengguna" membuka panel berisi formulir yang sama; simpan berhasil menutup panel dan memuat ulang daftar; simpan gagal menampilkan pesan dan isian tetap; "Ubah" membuka panel terisi; label Indonesia ("Peran", bukan "Role (master_role)"; tidak ada "CREATE USER", "Selected: -", "ID: 5 · Org:").
- [ ] Commit `feat(web): halaman Pengguna Admin menampilkan daftar dulu`.

### Task 9: Admin Organisasi, Cabang, Lokasi
**Files:** Modify `src/app/admin/organizations/page.tsx`, `branches/page.tsx`, `locations/page.tsx` + test tiap halaman. **Consumes:** `SlideOver`, `PageHead`.
- [ ] Pola dan test sama dengan Task 8 per halaman; tombol "Tambah organisasi" / "Tambah cabang" / "Tambah lokasi"; "(ID: 4)" tidak tampil di pilihan. Satu commit per halaman.

### Task 10: Admin Kontrak, Katalog produk, Produk organisasi
**Files:** Modify `src/app/admin/contracts/page.tsx`, `master-products/page.tsx`, `product-types/page.tsx` + test.
- [ ] Kontrak: kotak "N kontrak perlu ditindaklanjuti" tetap di atas daftar; "Tambah kontrak". Produk organisasi: satu istilah ("Produk organisasi") menggantikan "Inventory Items"/"Assign master product". Satu commit per halaman.

### Task 11: Admin Engineer, Grup tim, Anggota tim, Tim organisasi
**Files:** Modify `src/app/admin/engineers/page.tsx`, `team-groups/page.tsx`, `team-members/page.tsx`, `organization-teams/page.tsx` + test.
- [ ] Pola Task 8. Grup tim: kolom "Menangani kategori" menjadi pilihan dari daftar kategori tiket yang sudah dipakai formulir tiket bila daftar itu tersedia di web tanpa API baru; kalau tidak, tetap isian teks dengan penjelasan. Satu commit per halaman.

### Task 12: Admin Pengumuman dan teks Dashboard
**Files:** Modify `src/app/admin/announcements/page.tsx`, `announcements/new/page.tsx`, `announcements/[id]/edit/page.tsx`, `src/app/admin/page.tsx`, `src/components/admin/DashboardOverview.tsx` + test.
- [ ] Pengumuman: daftar bergaris, tombol tahap status, "Tulis pengumuman"; teks teknis ("Body (HTML)", "starts_at", "ends_at") diganti. Dashboard: hanya teks ("Open"→"Terbuka", "Closed"→"Ditutup", "Refresh"→"Muat ulang", "Client Facing"→"Untuk customer") dan judul lewat `PageHead`.

### Task 13: Halaman masuk dengan animasi
**Files:** Create `src/app/(auth)/login-story.tsx` + test, CSS animasi di `src/app/globals.css` (awalan kelas `k-`); Modify `src/app/(auth)/login/page.tsx`, `login-form.tsx`, `src/app/(auth)/auth-card.tsx` + test yang ada.
**Interfaces — Produces:** `LoginStory()` (panel kiri: merek, gambar SVG, kalimat utama, pelacak, keterangan).
- [ ] Test gagal dulu: gambar ber-`role="img"` dengan `aria-label` yang menyebut kendala, tiket, dikerjakan, selesai; keempat keterangan ada di DOM dan pembungkusnya `aria-hidden`; formulir masuk tetap punya Email, Kata sandi, reCAPTCHA, tombol "Masuk", tautan "Lupa kata sandi?"; semua test `login-form.test.tsx` yang ada tetap hijau.
- [ ] Markup SVG dan keyframe disalin dari papan "Halaman masuk" di artifact (berkas sumber diberikan di brief). `@media (prefers-reduced-motion: reduce)` mematikan semua animasi `k-`.
- [ ] Halaman lupa kata sandi dan atur ulang kata sandi memakai latar dan kartu yang serasi (petrol), tanpa animasi.
- [ ] Commit `feat(web): halaman masuk gaya baru dengan animasi cerita tiket`.

### Task 14: Pemeriksaan akhir (dikerjakan pengendali, bukan subagent)
- [ ] Suite web penuh + `tsc --noEmit` + `pnpm -C apps/client build`.
- [ ] Browser (server lokal): staf, customer, superadmin; tiap halaman yang dirombak di 1360 px dan 390 px; daftar aksi tiap tugas dicoba.
- [ ] Ledger + laporan ke user; gabung ke `uji/gabungan` hanya setelah user setuju.
