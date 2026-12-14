# Revisi pasca-E2E Tahap 5 — Privasi & keamanan · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customer hanya melihat nama PIC terakhir di riwayat tiket (B13); lampiran tiket disimpan privat dan hanya bisa diunduh lewat Kosalla setelah login (R3).

**Architecture:** B13 = perubahan presentasi di `TicketHistoryService::forCustomer` (data event tetap utuh). R3 = satu konstanta disk lampiran (`local`, root `storage/app/private`) dipakai semua penulisan/unduh/hapus, unduh jatuh ke disk `public` untuk file lama, plus perintah `attachments:make-private` untuk memindahkan file lama. Tanpa migrasi.

**Tech Stack:** Laravel 12 PHPUnit (`kosalla_test_revisi`), `Storage::fake`.

**Spec:** `docs/superpowers/specs/2026-12-10-revisi-pasca-e2e-design.md` (Tahap 5)

## Global Constraints

- Tidak ada perubahan database. Tidak ada file yang dihapus sebelum salinannya di disk privat terverifikasi (ukuran sama).
- Bagian FE B13 (nama divisi di form buat tiket) sudah selesai di tahap 2 (`PicField`, 33c7341) — tidak dikerjakan ulang.
- FE sudah memakai `download_url` API (berotorisasi) untuk lampiran; tidak ada tautan langsung `/storage/...` → tidak ada perubahan FE.
- Logo organisasi / file lain di disk `public` tidak disentuh.
- Test API `bash <scratchpad>/trev.sh test --filter <Nama>` (baseline 760); web tetap 523.
- Commit identitas git user, tanpa atribusi Claude, tidak di-push.

## Review Focus

- File lama yang masih di disk `public` tetap bisa diunduh setelah deploy, sebelum perintah pemindahan dijalankan. Test di Task 2.
- File yang hilang di kedua disk → 404 pesan "File tidak ditemukan…", bukan 500. Test di Task 2.
- Perintah pemindahan dijalankan dua kali → aman, tidak ada file terhapus tanpa salinan. Test di Task 3.
- Hapus organisasi menghapus lampiran di disk privat maupun public. Test di Task 2.
- Customer: tiket yang PIC-nya pernah berganti tiga kali → hanya satu nama (yang terakhir) muncul. Test di Task 1.

---

### Task 1: B13 — riwayat customer hanya nama PIC terakhir

**Files:**
- Modify: `app/Services/TicketHistoryService.php` (`forCustomer`, `customerTitle`)
- Test: `tests/Feature/Penugasan/TicketHistoryEndpointTest.php` (tambah)

**Interfaces:**
- Event `pic_auto` / `pic_changed` untuk customer: hanya event PIC TERAKHIR berjudul `Tiket ditangani {nama}` (pic_auto) / `Tiket kini ditangani {nama}` (pic_changed); event PIC sebelumnya berjudul `Ditangani tim Viriya`. Riwayat staf tidak berubah.

- [ ] **Step 1: Test gagal** — tiket: pic_auto Sari → pic_changed ke Andi → pic_changed ke Dina; `GET` riwayat sebagai customer → judul event PIC = `['Ditangani tim Viriya', 'Ditangani tim Viriya', 'Tiket kini ditangani Dina DBA']`, tidak ada teks `Sari` / `Andi` di seluruh payload; sebagai staf → tiga nama tetap muncul.
- [ ] **Step 2: Jalankan** `--filter TicketHistoryEndpointTest` → FAIL.
- [ ] **Step 3: Implementasi** — di `forCustomer` cari id event PIC terakhir (`pic_auto`/`pic_changed`), event PIC lain diberi judul `Ditangani tim Viriya`.
- [ ] **Step 4: Jalankan** `--filter "TicketHistory|DeactivateAccount"` → PASS.
- [ ] **Step 5: Commit** `"Riwayat tiket customer: hanya nama PIC terakhir (B13)"`

---

### Task 2: R3 — lampiran baru disimpan privat, unduh tetap jalan untuk file lama

**Files:**
- Modify: `app/Models/TicketAttachment.php` (`DISK = 'local'`, `LEGACY_DISK = 'public'`, helper), `app/Http/Controllers/Api/TicketAttachmentController.php` (store ~127, download ~180), `app/Http/Controllers/Api/TicketCommentController.php` (~289), `app/Services/PendingUploadService.php` (~165), `app/Http/Controllers/Api/OrganizationController.php` (~120)
- Test: `tests/Feature/Ticket/TicketAttachmentControllerTest.php`, `TicketCommentUploadLinkTest.php`, `PendingUploadControllerTest.php`, `Portal/PortalTicketUploadLinkTest.php`, `Penugasan/VisibilityTest.php`, `TicketCommentControllerTest.php` (ganti fake/assert disk `public` → `TicketAttachment::DISK`; tambah test baru)

**Interfaces:**
- Produces: `TicketAttachment::DISK = 'local'`, `TicketAttachment::LEGACY_DISK = 'public'`, `TicketAttachment::diskFor(string $path): ?string` — disk tempat file berada (privat dulu, lalu public), null bila tidak ada di keduanya.
- Semua penyimpanan lampiran baru → `DISK`. Unduh → `diskFor($path)`; null → 404 `File tidak ditemukan. Mungkin sudah dihapus.` Hapus organisasi → hapus di kedua disk.

- [ ] **Step 1: Test gagal** (tambah di `TicketAttachmentControllerTest`): unggah lampiran → file ada di disk `local`, tidak ada di `public`; file lama yang hanya ada di `public` → unduh 200; file tidak ada di keduanya → 404 + pesan; balasan dengan lampiran (TicketComment) dan lampiran lewat upload sementara (PendingUploadService::attach) → file di disk `local`. Hapus organisasi → file di kedua disk terhapus.
- [ ] **Step 2: Jalankan** `--filter "TicketAttachment|TicketCommentUploadLink|PendingUpload|PortalTicketUploadLink|Visibility|TicketCommentController|Organization"` → FAIL (test baru), sesuaikan test lama yang memalsukan disk `public` agar memalsukan kedua disk.
- [ ] **Step 3: Implementasi** sesuai Interfaces.
- [ ] **Step 4: Jalankan** filter yang sama → PASS.
- [ ] **Step 5: Commit** `"Lampiran tiket disimpan privat, file lama tetap bisa diunduh (R3)"`

---

### Task 3: R3 — perintah `attachments:make-private`

**Files:**
- Create: `app/Console/Commands/MakeAttachmentsPrivate.php` (atau closure di `routes/console.php` mengikuti pola proyek — pakai closure, sama dengan perintah lain)
- Modify: `routes/console.php`
- Test: `tests/Feature/Ticket/MakeAttachmentsPrivateTest.php` (baru)

**Interfaces:**
- Produces: perintah `attachments:make-private`: untuk tiap `ticket_attachments.path` yang ada di `public` dan belum ada di `local` → salin (stream), cek ukuran sama, baru hapus asal. Sudah ada di `local` dan masih ada di `public` dengan ukuran sama → hapus salinan public. Ringkasan: `Dipindah: {n} · Sudah privat: {m} · Tidak ditemukan: {k}`. Bila ukuran beda → jangan hapus asal, hitung sebagai `Gagal: {g}` dan keluar dengan kode ≠ 0.

- [ ] **Step 1: Test gagal** — 2 file di public, 1 sudah privat, 1 tidak ada → output `Dipindah: 2 · Sudah privat: 1 · Tidak ditemukan: 1`, file pindah ke `local`, hilang dari `public`; jalankan lagi → `Dipindah: 0 · Sudah privat: 3 · Tidak ditemukan: 1`, tidak ada file hilang.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi**.
- [ ] **Step 4: Jalankan** → PASS; lalu suite penuh API + web.
- [ ] **Step 5: Commit** `"Perintah attachments:make-private untuk memindahkan lampiran lama (R3)"`

---

## Selesai tahap 5
- Suite API + web hijau. Jalankan `attachments:make-private` di DB/storage lokal dev, uji unduh lampiran lama & baru di browser (inline), uji riwayat customer.
- Ledger + memori; catatan deploy: setelah `php artisan migrate`, jalankan sekali `php artisan attachments:make-private`.
- Lanjut: merge `fix/revisi-e2e` → `uji/gabungan` (lokal), lalu brainstorming fitur baru (AI KLH, dokumen management, WhatsApp Business).
