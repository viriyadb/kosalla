# Persentase Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lampiran mulai terunggah begitu dipilih (satu per satu, dengan persentase dan sisa waktu, bisa dibatalkan dan dicoba lagi), lalu Kirim hanya menautkan lampiran yang sudah terunggah.

**Architecture:** Laravel mendapat tabel `pending_uploads` (file sementara milik user, di disk privat `local`), rute `POST/DELETE /api/uploads`, dan `upload_ids[]` di `POST /portal/tickets` serta `POST /tickets/{ticket}/comments` yang menautkan lampiran di dalam transaksi pembuatan tiket/balasan lewat `PendingUploadService`. Command terjadwal membersihkan yang lebih tua dari 24 jam. Next.js mendapat helper XHR (`src/lib/uploads.ts`), hook antrean (`src/hooks/useUploadQueue.ts`), dan `AttachmentPicker` baru yang dipakai dua halaman portal.

**Tech Stack:** Laravel 12 (PHP 8.4, PHPUnit, Postgres test DB), Next.js 16 / React 19, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-07-persentase-upload-design.md`

## Global Constraints

- Branch lokal `feat/persentase-upload` di `.worktrees/persentase-upload`. **Jangan push.** Commit dengan identitas git user; tanpa `Co-Authored-By`, tanpa nama/email Claude/Anthropic, tanpa "Generated with".
- Semua teks yang dilihat user berbahasa Indonesia, persis seperti di SPEC bagian Teks.
- Aturan file server untuk unggah sementara: `max:10240`, `mimes:pdf,png,jpg,jpeg,doc,docx,xls,xlsx,txt,zip`. Jalur lama `files[]` tidak diubah.
- Maks 10 lampiran sementara per user; maks 5 per tiket baru / per balasan.
- Test API memakai DB sendiri `kosalla_test_upload` (phpunit.xml memaksa `DB_DATABASE`, jadi dijalankan dengan salinan config di scratchpad yang mengganti nilainya):
  ```bash
  cd kosalla-api
  PHP=/c/Users/Name/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.NTS.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe
  export DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test DB_DATABASE=kosalla_test_upload
  PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" "$PHP" artisan migrate --env=testing --force
  "$PHP" vendor/bin/phpunit --configuration <scratchpad>/phpunit.upload.xml [--filter Name]
  ```
- Test WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>`; typecheck `npx tsc --noEmit`.

## Review Focus

1. User A tidak bisa menautkan/menghapus lampiran sementara user B (Task 1, 2, 3).
2. Gagal menautkan = tiket/balasan tidak dibuat sama sekali (Task 2, 3).
3. Lampiran sementara tidak muncul di daftar lampiran tiket (Task 2).
4. Putus koneksi tidak mengulang file yang sudah selesai (Task 6).
5. Kirim tidak bisa ditekan selama ada file mengunggah/antre/gagal (Task 7).

---

### Task 1: Tabel `pending_uploads` + `POST/DELETE /api/uploads`

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_07_000001_create_pending_uploads_table.php`
- Create: `kosalla-api/app/Models/PendingUpload.php`
- Create: `kosalla-api/app/Services/PendingUploadService.php` (`store(User, UploadedFile): PendingUpload`, `countFor(User)`, `delete(PendingUpload)`)
- Create: `kosalla-api/app/Http/Controllers/Api/PendingUploadController.php` (`store`, `destroy`)
- Modify: `kosalla-api/routes/api.php` (grup SHARED)
- Test: `kosalla-api/tests/Feature/Ticket/PendingUploadControllerTest.php`

- [ ] Test gagal: guest 401; sukses 201 + file ada di disk `local` + baris ada; 10 MB+ 422; `.exe` 422; batas 10 → 422 dengan pesan; delete pemilik 204 (baris + file hilang); delete orang lain 404 (baris tetap).
- [ ] Jalankan → merah. Implementasi. Migrate DB test. Jalankan → hijau. Commit `feat(api): unggah lampiran sementara (pending_uploads)`.

### Task 2: Tautkan `upload_ids[]` di balasan

**Files:**
- Modify: `kosalla-api/app/Services/PendingUploadService.php` (`attach(User, array $ids, Ticket, ?TicketComment, string $dir): array`)
- Modify: `kosalla-api/app/Http/Controllers/Api/TicketCommentController.php`
- Test: `kosalla-api/tests/Feature/Ticket/TicketCommentUploadLinkTest.php`

- [ ] Test gagal: sukses (lampiran di komentar, file di `public` `tickets/{t}/comments/{c}/`, baris pending dan file sementara hilang); id milik user lain → 422 dan tidak ada komentar baru; id tidak ada → 422; `files[]` + `upload_ids` > 5 → 422; custstaff tiket closed → 403 dan pending tetap; custstaff organisasi lain → 403; lampiran sementara tidak ada di `GET tickets/{t}/attachments`.
- [ ] Merah → implementasi → hijau. Commit `feat(api): tautkan lampiran sementara saat kirim balasan`.

### Task 3: Tautkan `upload_ids[]` di tiket baru

**Files:**
- Modify: `kosalla-api/app/Http/Requests/Ticket/StoreTicketRequest.php`
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php`
- Test: `kosalla-api/tests/Feature/Portal/PortalTicketUploadLinkTest.php`

- [ ] Test gagal: sukses (lampiran tiket `ticket_comment_id` NULL, `attachments_count` 1, file di `tickets/{t}/attachments/`); id milik orang lain → 422 dan tiket tidak dibuat; > 5 id → 422.
- [ ] Merah → implementasi → hijau. Commit `feat(api): tautkan lampiran sementara saat buat tiket`.

### Task 4: Pembersihan otomatis

**Files:**
- Create: `kosalla-api/app/Console/Commands/PurgePendingUploads.php` (`uploads:purge-pending {--hours=24}`)
- Modify: `kosalla-api/routes/console.php` (`Schedule::command('uploads:purge-pending')->hourly()`)
- Test: `kosalla-api/tests/Feature/Ticket/PurgePendingUploadsTest.php`

- [ ] Test gagal: yang 25 jam hilang beserta file, yang 1 jam tetap; output menyebut jumlah; jadwal terdaftar (cari event di `Schedule` dengan command `uploads:purge-pending` dan ekspresi `0 * * * *`).
- [ ] Merah → implementasi → hijau. Jalankan semua test API. Commit `feat(api): bersihkan lampiran sementara lebih dari 24 jam`.

### Task 5: Helper `src/lib/uploads.ts`

**Files:**
- Create: `apps/client/src/lib/uploads.ts`, Test: `apps/client/src/lib/uploads.test.ts`
- Modify: `apps/client/src/lib/api.ts` (ekspor `getToken`)

- [ ] Test gagal: `validateAttachment` (jenis, tanpa ekstensi, ukuran, jumlah, lolos), `formatSize`, `formatRemaining`, `estimateRemainingSeconds`, `uploadPendingFile` dengan XHR palsu (URL + header Authorization + FormData `file`, progres dipetakan ke ukuran file, sukses → upload, status 422 → `server` + pesan, onerror → `network`, abort → `aborted`), `deletePendingUpload` memanggil DELETE dan menelan error.
- [ ] Merah → implementasi → hijau + tsc. Commit `feat(web): helper unggah lampiran dengan progres (XHR)`.

### Task 6: Hook `useUploadQueue`

**Files:**
- Create: `apps/client/src/hooks/useUploadQueue.ts`, Test: `apps/client/src/hooks/useUploadQueue.test.ts`

- [ ] Test gagal (mock `@/lib/uploads` dengan upload terkendali): satu per satu; tolak file tidak valid dengan pesan; progres; batal saat `up` memanggil abort dan lanjut ke berikutnya; batal `done` memanggil delete; network error → berjalan + antre gagal, yang selesai tetap; retry mengunggah lagi; server error hanya file itu, lanjut; `ready`/`uploadIds`; `clear`.
- [ ] Merah → implementasi → hijau + tsc. Commit `feat(web): antrean unggah lampiran satu per satu`.

### Task 7: `AttachmentPicker` + halaman + route Next

**Files:**
- Modify: `apps/client/src/components/portal/AttachmentPicker.tsx`, Test: `apps/client/src/components/portal/AttachmentPicker.test.tsx`
- Modify: `apps/client/src/app/portal/tickets/new/page.tsx`, `apps/client/src/app/portal/tickets/[id]/page.tsx`
- Modify: `apps/client/src/app/api/tickets/route.ts`, Test: `apps/client/src/app/api/tickets/route.test.ts`

- [ ] Test gagal: picker menampilkan baris mengunggah (persen + sisa waktu + Batalkan), gagal (Coba lagi + Hapus), selesai (Hapus), pesan tolak, ringkas >1 file; route meneruskan semua `upload_ids[]` ke `portal/tickets`.
- [ ] Merah → implementasi → hijau. Jalankan semua test WEB + tsc + eslint file yang disentuh. Commit `feat(web): persentase upload di tiket baru dan balasan`.

### Akhir

- [ ] Self-review diff terhadap SPEC. Semua test API + WEB hijau, tsc bersih.
