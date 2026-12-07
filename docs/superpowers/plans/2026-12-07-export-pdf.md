# Export Tiket ke PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Superadmin dan staf Viriya bisa mengunduh PDF report daftar tiket satu organisasi dan PDF satu tiket beserta percakapannya, tanpa SLA dan tanpa membocorkan catatan internal atau organisasi lain.

**Architecture:** Dua rute baru di grup `master_role:viriyastaff,superadmin` (`GET /api/tickets/report-pdf`, `GET /api/tickets/{ticket}/pdf`) → `TicketPdfController`. Aturan lihat di `TicketVisibilityService` (salinan aturan `PortalTicketController`), penyusunan data dan format di `TicketPdfService`, tampilan di dua view Blade DomPDF yang berbagi satu partial kepala/kaki. FE: helper `lib/ticket-pdf.ts`, komponen `TicketPdfButton` (detail tiket) dan `ReportPdfDialog` (daftar tiket), plus tombol Export PDF di Dashboard Admin.

**Tech Stack:** Laravel 12 (PHP 8.4, PHPUnit, Postgres test DB), barryvdh/laravel-dompdf (dompdf 3.1), Next.js 16 / React 19, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-07-export-pdf-design.md`

## Global Constraints

- Branch lokal `feat/export-pdf` di `.worktrees/export-pdf`. **Jangan push.** Commit dengan identitas git user; tanpa `Co-Authored-By`, tanpa nama/email Claude/Anthropic, tanpa "Generated with".
- Tanpa migration. Jangan `migrate:fresh/refresh/wipe` (DB test dipakai bersama).
- Tanpa SLA di mana pun (tidak memakai `TicketSlaService`, tidak ada kata "SLA" di view).
- Semua waktu di PDF: `Asia/Jakarta`, bulan `Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des`. Contoh: cetak `7 Des 2026 10.40 WIB`, tabel report `05/11/26 09.00`, tiket `21/11/2026 09.14`, tanggal `1 Nov 2026`.
- Batas report: `TicketPdfService::REPORT_LIMIT = 500`.
- Pesan (persis):
  - Lewat batas, staf: `Ada {n} tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal.`
  - Lewat batas, superadmin: `Ada {n} tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal, atau unduh Excel.`
  - `Organisasi tidak ditemukan.` (404), `Anda tidak punya akses ke organisasi ini.` (403), `Anda tidak punya akses ke tiket ini.` (403)
  - FE gagal tanpa pesan server: `Gagal membuat PDF. Coba lagi.`
  - FE petunjuk internal: `PDF diberi tanda INTERNAL. Jangan kirim ke customer.`
- Tanda internal: `INTERNAL · JANGAN DIKIRIM KE CUSTOMER` (kepala tiap halaman) dan ` · INTERNAL` di kaki.
- Perintah test API:
  ```bash
  cd kosalla-api
  PHP=/c/Users/Name/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.NTS.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe
  export DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test
  "$PHP" artisan test --filter <NamaTest>
  ```
- Perintah test WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>`; typecheck `npx tsc --noEmit`.

## Review Focus

1. Catatan internal tanpa centang: isi **dan** lampirannya tidak boleh ada di data view → test Task 3.
2. Staf bertim tidak bisa mengambil organisasi/tiket di luar timnya; staf tanpa tim tetap bisa (aturan lama) → test Task 1, 3, 4.
3. Customer ditolak di kedua endpoint, juga kalau tiketnya milik organisasinya sendiri → test Task 3, 4.
4. Batas 500 dihitung sebelum data diambil, dan pesan superadmin menyebut Excel → test Task 4.
5. Filter tanggal WIB: tiket 31 Okt 23.30 WIB (= 31 Okt 16.30 UTC) tidak masuk `from=2026-11-01`; tiket 30 Nov 23.30 WIB (= 30 Nov 16.30 UTC) masuk `to=2026-11-30` → test Task 4.
6. Tidak ada kata "SLA" di HTML kedua PDF → test Task 3, 4.

---

### Task 1: Aturan lihat organisasi (`TicketVisibilityService`)

**Files:**
- Create: `kosalla-api/app/Services/TicketVisibilityService.php`
- Test: `kosalla-api/tests/Feature/Service/TicketVisibilityServiceTest.php`

**Interfaces:**
- Produces: `visibleOrganizationIds(User $user): ?Collection` (null = tidak dibatasi), `canSeeOrganization(User $user, int $orgId): bool`.

- [ ] **Step 1: Test gagal** — superadmin → null + bisa lihat org mana pun; viriyastaff tanpa tim → null; viriyastaff dengan tim aktif yang di-attach ke org A → `[A]`, bisa A, tidak bisa B; viriyastaff yang keanggotaan timnya `is_active=false` → null (fallback); custstaff → hanya org-nya.
- [ ] **Step 2: Jalankan → FAIL** (class tidak ada).
- [ ] **Step 3: Implementasi** (query sama dengan `PortalTicketController::index/show`: `teamGroups()->wherePivot('is_active', true)` → `organization_team_groups`).
- [ ] **Step 4: Jalankan → PASS.**
- [ ] **Step 5: Commit** — `feat(api): aturan lihat organisasi untuk export PDF`

### Task 2: Format dan nama file (`TicketPdfService`, bagian murni)

**Files:**
- Create: `kosalla-api/app/Services/TicketPdfService.php`
- Test: `kosalla-api/tests/Unit/TicketPdfServiceFormatTest.php`

**Interfaces:**
- Produces (static, murni): `wibDateTime(?Carbon)` (`21/11/2026 09.14`), `wibShort(?Carbon)` (`05/11/26 09.00`), `wibDate(Carbon)` (`1 Nov 2026`), `printedAt(Carbon)` (`7 Des 2026 10.40 WIB`), `duration(?int $seconds)` (`2 hari 3 jam` / `3 jam 10 mnt` / `45 mnt` / `0 mnt` / `—`), `fileSize(int $bytes)` (`512 B`, `310 KB`, `2,4 MB`), `statusLabel(?string)`, `priorityLabel(?string)`, `isClosedStatus(?string)`, `rangeLabel(?string $from, ?string $to)`, `reportFilename(Organization|string $slugSource, int $orgId, ?string $from, ?string $to)`, `ticketFilename(string $number, bool $internal)`, `limitMessage(int $n, bool $isSuperadmin)`, `REPORT_LIMIT = 500`.

- [ ] **Step 1: Test gagal** untuk setiap fungsi di atas (termasuk `ticketFilename('TCK-7-20261121-0012', true)` → `TCK-7-20261121-0012-internal.pdf`, karakter aneh → `-`; `reportFilename` → `report-tiket-pt-sinar-logistik-20261101-20261130.pdf`, `...-semua.pdf`, `...-awal-20261130.pdf`, `...-20261101-kini.pdf`, slug kosong → `report-tiket-org-12-semua.pdf`; `limitMessage(1234, true)` memakai `1.234`).
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** — `feat(api): format waktu WIB, ukuran file, dan nama file PDF tiket`

### Task 3: PDF satu tiket

**Files:**
- Create: `kosalla-api/app/Http/Controllers/Api/TicketPdfController.php` (method `ticket`)
- Modify: `kosalla-api/app/Services/TicketPdfService.php` (`ticketViewData(Ticket, bool $internal, User $printer, Carbon $now): array`)
- Create: `kosalla-api/resources/views/pdf/ticket-layout.blade.php` (partial kepala/kaki/CSS), `kosalla-api/resources/views/pdf/ticket-detail.blade.php`
- Modify: `kosalla-api/routes/api.php` (grup `master_role:viriyastaff,superadmin`)
- Test: `kosalla-api/tests/Feature/Ticket/TicketPdfControllerTest.php`

**Interfaces:**
- `GET /api/tickets/{ticket}/pdf?internal=1` → PDF download; data view berisi `internal`, `printedBy`, `printedAt`, `title`, `subtitle`, `rows` (label → nilai), `descriptionHtml`, `ticketAttachments` (`name`, `size`), `messages` (`author`, `side`, `at`, `isInternal`, `bodyHtml`, `attachments`).

- [ ] **Step 1: Test gagal** (tangkap data view dengan `View::composer('pdf.ticket-detail', ...)`, lalu render HTML dengan data itu):
  - guest 401; custstaff (tiket org-nya sendiri) 403; staf bertim di luar org → 403 + pesan; staf tanpa tim → 200; superadmin → 200 `application/pdf`.
  - tanpa `internal`: filename `<no>.pdf`; HTML tidak memuat isi catatan internal maupun nama lampirannya; tidak ada `INTERNAL`.
  - `internal=1`: filename `<no>-internal.pdf`; HTML memuat `INTERNAL · JANGAN DIKIRIM KE CUSTOMER`, `Catatan internal`, isi catatan, nama lampiran catatan; heading `termasuk catatan internal`.
  - isi: subjek, organisasi, `Dicetak oleh <nama> (Viriya)`, waktu cetak WIB, lampiran tiket `nama (ukuran)`, urutan pesan lama → baru, `<img>` di isi jadi `[gambar]`, `<script>` hilang, tidak ada `SLA`.
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implementasi.** Komentar diambil dengan `when(!$internal, fn ($q) => $q->where('is_internal', false))` (lampiran ikut relasi komentar, jadi ikut tersaring). Lampiran tiket: `whereNull('ticket_comment_id')`. Isi HTML: `HtmlSanitizer::clean()` lalu `<img>` → `[gambar]`. Render: `Pdf::loadView(...)->setPaper('a4')` dengan opsi sama seperti KB.
- [ ] **Step 4: PASS** + jalankan suite API penuh.
- [ ] **Step 5: Commit** — `feat(api): PDF satu tiket beserta percakapan`

### Task 4: PDF report + CORS

**Files:**
- Modify: `TicketPdfController` (method `report`), `TicketPdfService` (`reportQuery(...)`, `reportViewData(...)`), `routes/api.php`, `config/cors.php` (`exposed_headers` → `['Content-Disposition']`)
- Create: `kosalla-api/resources/views/pdf/ticket-report.blade.php`
- Test: `kosalla-api/tests/Feature/Ticket/TicketReportPdfTest.php`

**Interfaces:**
- `GET /api/tickets/report-pdf?organization_id=&from=&to=&status=` → PDF; data view berisi `internal=false`, `printedBy`, `printedAt`, `title`, `subtitle`, `meta`, `summary` (`total`, `open`, `closed`, `avg`), `rows` (`number`, `subject`, `status`, `priority`, `created`, `closed`, `duration`, `creator`).

- [ ] **Step 1: Test gagal:** guest 401; custstaff 403; validasi (`organization_id` wajib, `from` format, `to` < `from`, `status` asing) 422; org tidak ada 404; staf bertim di luar org 403; staf tanpa tim 200; superadmin 200 + filename; 501 tiket → 422 pesan staf / superadmin (Excel); 500 tiket → 200 (dibuat cepat dengan insert massal); filter WIB batas bawah/atas; filter status `closed` menangkap `close`; tiket organisasi lain tidak ikut; ringkasan (total/open/closed/rata-rata); urutan dari paling lama; kosong → baris "Tidak ada tiket dengan filter ini."; tidak ada `SLA`; `Access-Control-Expose-Headers` memuat `Content-Disposition` pada request dengan `Origin` yang diizinkan.
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implementasi.** Hitung `count()` dulu; lebih dari 500 → 422 sebelum `get()`. Eager-load `creator:id,name`.
- [ ] **Step 4: PASS** + suite API penuh.
- [ ] **Step 5: Commit** — `feat(api): PDF report daftar tiket per organisasi (maks 500)`

### Task 5: Helper FE `lib/ticket-pdf.ts`

**Files:**
- Modify: `apps/client/src/lib/api.ts` (ekspor `getToken`)
- Create: `apps/client/src/lib/ticket-pdf.ts`, `apps/client/src/lib/ticket-pdf.test.ts`

**Interfaces:**
- `ticketPdfUrl(id: number|string, internal: boolean): string`
- `reportPdfUrl(o: { organizationId: number; from?: string; to?: string; status?: string }): string`
- `type RangeKey = "d30" | "prev" | "ytd" | "all"`; `RANGE_OPTIONS`; `todayWib(now?: Date): string`; `presetRange(key: RangeKey, now?: Date): { from: string; to: string }` (kosong = tanpa batas)
- `filenameFromDisposition(h: string | null): string | null`
- `downloadPdf(url: string, fallbackName: string): Promise<void>` (throw `Error(message server | "Gagal membuat PDF. Coba lagi.")`)
- `reportFallbackName(orgId, from?, to?)`, `ticketFallbackName(number, internal)`

- [ ] **Step 1: Test gagal** (URL + query, preset di batas hari WIB — `2026-12-06T17:30:00Z` = 7 Des WIB, `d30` → `2026-11-08..2026-12-07`, `prev` → `2026-11-01..2026-11-30`, `ytd` → `2026-01-01..2026-12-07`, Januari `prev` → Desember tahun lalu; disposition biasa/`filename*`/kosong; `downloadPdf` sukses memakai nama dari header, header kosong → cadangan, 422 → pesan server, 500 tanpa JSON → pesan umum, Bearer token terkirim).
- [ ] **Step 2: FAIL.** **Step 3: Implementasi.** **Step 4: PASS + tsc.**
- [ ] **Step 5: Commit** — `feat(web): helper unduh PDF tiket dan report`

### Task 6: Tombol PDF di detail tiket

**Files:**
- Create: `apps/client/src/components/portal/TicketPdfButton.tsx`, `apps/client/src/components/portal/TicketPdfButton.test.tsx`
- Modify: `apps/client/src/app/portal/tickets/[id]/page.tsx` (render untuk `internal` saja)

- [ ] **Step 1: Test gagal:** default tanpa centang → `downloadPdf(ticketPdfUrl(id,false), "<no>.pdf")`; dicentang → URL `internal=1`, nama `-internal`, petunjuk INTERNAL tampil; gagal → pesan error tampil; selama proses tombol "Menyiapkan…" dan mati.
- [ ] **Step 2: FAIL.** **Step 3: Implementasi + pasang di kepala halaman (`!meLoading && internal`).** **Step 4: PASS + tsc.**
- [ ] **Step 5: Commit** — `feat(web): unduh PDF satu tiket dari halaman detail`

### Task 7: Dialog report di daftar tiket + tombol di Dashboard Admin

**Files:**
- Create: `apps/client/src/components/portal/ReportPdfDialog.tsx`, `apps/client/src/components/portal/ReportPdfDialog.test.tsx`
- Modify: `apps/client/src/app/portal/tickets/page.tsx` (muat `/auth/me`, tombol untuk peran 1/2), `apps/client/src/components/admin/DashboardOverview.tsx` (tombol Export PDF)

- [ ] **Step 1: Test gagal:** dialog default memilih org aktif; klik rentang cepat mengisi Dari/Sampai; Dari > Sampai → pesan + tombol mati; tanpa org → tombol mati; Unduh → `downloadPdf(reportPdfUrl({...}), fallback)`; 422 → pesan server tampil di dialog.
- [ ] **Step 2: FAIL.** **Step 3: Implementasi + pasang.** **Step 4: PASS + suite WEB penuh + tsc + eslint file yang disentuh.**
- [ ] **Step 5: Commit** — `feat(web): dialog report PDF di daftar tiket dan tombol PDF di dashboard`

### Penutup

- [ ] Self-review diff terhadap SPEC (kebocoran catatan internal, organisasi lain, SLA).
- [ ] Suite penuh API + WEB, tsc.
