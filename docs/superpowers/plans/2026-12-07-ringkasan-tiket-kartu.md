# Ringkasan Tiket — Kartu Fakta Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ganti baris fakta kecil di detail tiket dengan kartu 8 fakta (Status, Menunggu, Respons pertama, Dibuat, Ditutup, Percakapan, Lampiran, Pesan terakhir).

**Architecture:** API tidak diubah; satu test karakterisasi mengunci data yang dipakai kartu. FE: `src/lib/ticket-facts.ts` menghitung 8 sel (fungsi murni), `TicketFacts` merender kartu grid, page menaruh kartu di bawah header.

**Tech Stack:** Laravel 12 + PHPUnit (Postgres test di Docker), Next.js 16 / React 19, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-ringkasan-tiket-kartu-design.md` (adendum `2026-12-02-ringkasan-tiket-design.md`)

## Global Constraints

- Branch lokal `feat/ringkasan-tiket` (`.worktrees/ringkasan-tiket`). Jangan push. Commit dengan identitas git user, tanpa atribusi Claude/Anthropic.
- Teks persis: `Status`, `Menunggu`, `Respons pertama`, `Dibuat`, `Ditutup`, `Percakapan`, `Lampiran`, `Pesan terakhir`, `Open`, `Closed`, `· terbuka `, `· ditangani `, `Balasan Viriya`, `Balasan customer`, `Balasan Anda`, `· sejak `, `setelah dibuat`, `Belum ada`, `N pesan`, `· N catatan internal`, `N file`, `Tidak ada`, `–` (en dash).
- Tanpa warna/peringatan umur tiket. Tanpa migrasi (DB test dipakai bersama).
- Test API: `artisan test` dengan `DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test` (PHP 8.4 WinGet). Test WEB: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run`, `npx tsc --noEmit`.

## Review Focus

1. Customer tidak pernah mendapat apa pun dari catatan internal: penonton non-staf membuang `is_internal` sebelum menghitung → test Task 2 (data customer sengaja berisi catatan internal).
2. Status `close` dan `closed` → `Closed`, `Menunggu` `–` → test Task 2.
3. Respons pertama = balasan staf publik dengan waktu terkecil, bukan elemen pertama array (API urut terbaru dulu) → test Task 2.
4. Lampiran catatan internal tidak dihitung, juga untuk staf → test Task 2.
5. Kartu ikut berubah setelah `loadComments()`/`loadTicket()` (dihitung lewat `useMemo` dari state) → cek Task 3.

---

### Task 1: Test karakterisasi data kartu (API)

**Files:**
- Create: `kosalla-api/tests/Feature/Ticket/TicketSummaryDataTest.php` (file baru supaya tidak bentrok dengan branch lain yang menambah test di `TicketCommentControllerTest`)

**Interfaces:**
- Mengunci: `GET /api/tickets/{id}/comments` untuk custstaff tidak berisi catatan internal (beserta lampirannya); tiap lampiran balasan membawa `size` (int); `GET /api/portal/tickets/{id}` membawa `attachments[].size` dan `creator.name`.

- [ ] **Step 1: Tulis test** — `test_custstaff_comments_exclude_internal_notes_and_their_attachments`, `test_staff_comments_include_internal_flag_and_attachment_size`, `test_show_returns_ticket_attachment_sizes`.
- [ ] **Step 2: Jalankan.** Karakterisasi: perilaku sudah ada, jadi diharapkan langsung lolos. Untuk membuktikan test bisa gagal, ubah sementara satu assert (mis. jumlah balasan) dan lihat merah, lalu kembalikan.
- [ ] **Step 3: Commit** — `test(api): kunci data kartu ringkasan tiket`

### Task 2: Fungsi 8 fakta kartu

**Files:**
- Modify: `apps/client/src/lib/ticket-facts.ts`
- Modify: `apps/client/src/lib/ticket-facts.test.ts`

**Interfaces:**
- Produces:
  - `type TicketFactInput = { status: string; created_at: string; creator_name?: string | null; closed_at?: string | null; closed_by_name?: string | null; attachments?: { size?: number | null }[] | null }`
  - `type CommentFactInput = { created_at: string; is_internal: boolean; user?: {...} | null; attachments?: { size?: number | null }[] | null }`
  - `type TicketFact = { label: string; value: string; detail?: string }`
  - `ticketFacts(ticket, comments, viewerIsStaff, now, fmt): TicketFact[]` — selalu 8 sel dengan urutan label: Status, Menunggu, Respons pertama, Dibuat, Ditutup, Percakapan, Lampiran, Pesan terakhir.
  - `formatDuration`, `formatAgo` (tetap), `formatSize(bytes: number): string` (baru).

- [ ] **Step 1: Test gagal** (`fmt = (iso) => "F(" + iso + ")"`, `now` tetap):
  - tiket open dilihat staf (balasan: customer, staf, customer, catatan internal; urutan acak): Status `Open` / `· terbuka 11 hari 1 jam`; Menunggu `Balasan Viriya` / `· sejak F(<balasan customer terakhir>)`; Respons pertama `48 menit` / `setelah dibuat`; Dibuat `F(created)` / `· Hendra Gunawan`; Ditutup `–`; Percakapan `3 pesan` / `· 1 catatan internal`; Lampiran `2 file` / `9,0 MB`; Pesan terakhir `Andi Pratama (catatan internal)` / `· 1 jam lalu`.
  - tiket yang sama dilihat customer (data sengaja berisi catatan internal + lampirannya): Percakapan `3 pesan` tanpa detail; Pesan terakhir `Hendra Gunawan` (bukan catatan internal); Lampiran tidak menghitung lampiran catatan internal.
  - terakhir publik dari staf: staf → `Balasan customer`, customer → `Balasan Anda`.
  - tanpa balasan: Menunggu `Balasan Viriya` / `· sejak F(created)`; Respons pertama `Belum ada`; Percakapan `0 pesan`; Lampiran `Tidak ada`; Pesan terakhir `–`.
  - closed: Status `Closed` / `· ditangani 2 hari 7 jam` (18 Nov 08.30 → 20 Nov 16.02); Menunggu `–`; Ditutup `F(closed_at)` / `· Sari Wulandari`.
  - status `close` tanpa `closed_at`: Status `Closed` tanpa detail; Ditutup `–`; Menunggu `–`.
  - status `in_progress`: Status `in_progress` / `· terbuka …`.
  - penutup null → Ditutup tanpa detail.
  - `user` null → `Pengguna`; pengirim tanpa role dianggap customer.
  - `formatSize`: 500 → `1 KB`, 655 360 → `640 KB`, 1 048 576 → `1,0 MB`, 9 479 127 → `9,0 MB`.
  - `formatDuration` / `formatAgo` tetap (test lama dipertahankan).
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan test file + tsc** (page masih memakai bentuk lama `by`; tsc boleh merah di page sampai Task 3 — kalau merah, Task 2 dan 3 tetap commit terpisah, tsc penuh hijau di akhir Task 3).
- [ ] **Step 5: Commit** — `feat(web): delapan fakta kartu ringkasan tiket`

### Task 3: Kartu di halaman detail tiket

**Files:**
- Modify: `apps/client/src/components/portal/TicketFacts.tsx`
- Modify: `apps/client/src/components/portal/TicketFacts.test.tsx`
- Modify: `apps/client/src/app/portal/tickets/[id]/page.tsx`

**Interfaces:**
- Consumes: `ticketFacts`, `TicketFact` (Task 2).
- Produces: `export function TicketFacts({ facts }: { facts: TicketFact[] })` — `<dl>` grid 2 kolom / `md:` 4 kolom; tiap sel `<div><dt>label</dt><dd>value{detail && <span> detail</span>}</dd></div>`; tidak merender apa pun kalau `facts` kosong.
- Page: hapus `<TicketFacts>` dari kolom kiri header; render `{ticket && !loading && <TicketFacts facts={facts} />}` setelah header (sebelum Alerts). `useMemo` mengirim `attachments` tiket.

- [ ] **Step 1: Test gagal** — render 8 sel → ada `<dl>`, 8 `<dt>`, teks `Status`/`Open`/`· terbuka 11 hari`; keterangan dalam `<span>` yang tidak tebal; facts kosong → container kosong; kelas grid `grid-cols-2` dan `md:grid-cols-4`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi komponen + sambungkan di page.**
- [ ] **Step 4: Vitest penuh + tsc + eslint file yang disentuh.**
- [ ] **Step 5: Commit** — `feat(web): kartu ringkasan tiket di detail tiket`
