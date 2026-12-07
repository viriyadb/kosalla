# Ringkasan Tiket Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu baris fakta (dibuat, ditutup, lama, pesan terakhir) di bawah nomor tiket pada halaman detail tiket.

**Architecture:** API detail tiket menambah `closed_by_name`. FE menghitung fakta di fungsi murni `src/lib/ticket-facts.ts`, lalu komponen kecil `TicketFacts` merender hasilnya di header `portal/tickets/[id]/page.tsx`.

**Tech Stack:** Laravel 12 + PHPUnit (Postgres test di Docker), Next.js 16 / React 19, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-ringkasan-tiket-design.md`

## Global Constraints

- Branch lokal `feat/ringkasan-tiket` (`.worktrees/ringkasan-tiket`). Jangan push. Commit dengan identitas git user, tanpa atribusi Claude/Anthropic.
- Teks persis: `Dibuat`, `oleh`, `Ditutup`, `Terbuka`, `Lama penanganan`, `Pesan terakhir:`, `(Viriya)`, `(customer)`, `(catatan internal)`, `N menit lalu`, `N jam lalu`, `N hari M jam`, `N jam M menit`, `N menit`.
- Tanpa warna/peringatan umur tiket.
- Test API: `docker start kosalla-test-pg`, lalu `artisan test` dengan `DB_HOST=127.0.0.1 DB_PORT=54329 DB_USERNAME=postgres DB_PASSWORD=kosalla_test` (PHP 8.4 WinGet). Test WEB: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run`, `npx tsc --noEmit`.

## Review Focus

1. Tiket closed tanpa `closed_at` (tiket lama) tidak boleh tampil "Terbuka" → test di Task 2.
2. Balasan pengirimnya sudah dihapus (`user` null) → nama `Pengguna`, tidak crash → test di Task 2.
3. Urutan balasan dari API bisa berubah; pesan terakhir = `created_at` terbesar, bukan elemen pertama → test di Task 2.
4. Waktu "sekarang" sedikit di belakang `created_at` balasan (jam klien terlambat) → `0 menit lalu`, bukan angka negatif → test di Task 2.
5. Setelah reopen (`closed_at` null, status open) kembali "Terbuka" → test di Task 2.

---

### Task 1: API `closed_by_name` di detail tiket

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php` (`show`)
- Test: `kosalla-api/tests/Feature/Portal/PortalTicketControllerTest.php`

**Interfaces:**
- Produces: `data.closed_by_name: string|null` dan `data.closed_at` (sudah ada) di `GET /api/portal/tickets/{id}`; key `closed_by` tetap id (bukan objek relasi).

- [ ] **Step 1: Test gagal** — `test_show_includes_closer_name_for_closed_ticket`: tiket org sendiri, `closed_by` = user staf `Andi Pratama`, `closed_at` diisi → `data.closed_by_name === 'Andi Pratama'`, `data.closed_by === <id staf>`, `data.closed_at` tidak null. `test_show_closer_name_is_null_for_open_ticket` → `data.closed_by_name` null.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi** — sebelum `$ticket->toArray()`: `$ticket->setAttribute('closed_by_name', $ticket->closedBy?->name); $ticket->unsetRelation('closedBy');` (pola `TicketController`).
- [ ] **Step 4: Jalankan `PortalTicketControllerTest`, pastikan lolos.**
- [ ] **Step 5: Commit** — `feat(api): nama penutup di detail tiket`

### Task 2: Fungsi fakta tiket

**Files:**
- Create: `apps/client/src/lib/ticket-facts.ts`
- Test: `apps/client/src/lib/ticket-facts.test.ts`

**Interfaces:**
- Produces:
  - `type TicketFactInput = { status: string; created_at: string; creator_name?: string | null; closed_at?: string | null; closed_by_name?: string | null }`
  - `type CommentFactInput = { created_at: string; is_internal: boolean; user?: { name?: string | null; master_role?: string | null; master_role_id?: number | null } | null }`
  - `type TicketFact = { label: string; value: string; by?: string }`
  - `ticketFacts(ticket: TicketFactInput, comments: CommentFactInput[], viewerIsStaff: boolean, now: Date, fmt: (iso: string) => string): TicketFact[]`
  - `formatDuration(ms: number): string`, `formatAgo(iso: string, now: Date, fmt: (iso: string) => string): string`
- Urutan keluaran: `Dibuat` (value = fmt(created_at), by = creator_name bila ada) → `Ditutup` (bila closed: value = fmt(closed_at) atau `""` bila tanpa closed_at; by = closed_by_name bila ada) → `Terbuka`/`Lama penanganan` (value = durasi; dilewati bila closed tanpa closed_at) → `Pesan terakhir:` (value = `<nama> <asal>, <kapan>`; dilewati bila tanpa balasan).
- Tiket dianggap closed kalau `closed_at` ada atau `status.toLowerCase() === "closed"`.
- Staf Viriya = `master_role_id` 1/2 atau `master_role` `superadmin`/`viriyastaff` (sama dengan `isViriyaUser` di page).

- [ ] **Step 1: Test gagal** (`fmt = (iso) => "F(" + iso + ")"`, `now` tetap):
  - open: Dibuat + by, `Terbuka` `11 hari 1 jam`, pesan terakhir dari staf dilihat customer → `Andi Pratama (Viriya), 2 jam lalu`.
  - closed: `Ditutup` value `F(<closed_at>)` by `Andi Pratama`, `Lama penanganan` `3 jam 10 menit`.
  - closed tanpa `closed_at` → ada `Ditutup` value `""`, tidak ada `Terbuka`/`Lama penanganan`.
  - reopen (`status` open, `closed_at` null) → `Terbuka`, tanpa `Ditutup`.
  - penutup null → `Ditutup` tanpa `by`.
  - staf melihat catatan internal terakhir → `Sari Wulandari (catatan internal), 5 menit lalu`; staf melihat balasan customer → `(customer)`; customer melihat balasan customer → nama saja.
  - urutan balasan acak → yang dipilih `created_at` terbesar.
  - `user` null → `Pengguna`.
  - tanpa balasan → tidak ada `Pesan terakhir:`.
  - `formatDuration`: 25 menit → `25 menit`; 3 jam → `3 jam`; 3 jam 10 menit; 1 hari → `1 hari`; 11 hari 1 jam.
  - `formatAgo`: −30 detik → `0 menit lalu`; 59 menit → `59 menit lalu`; 2 jam; 25 jam → `F(iso)`.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan test + vitest penuh + tsc.**
- [ ] **Step 5: Commit** — `feat(web): fungsi fakta ringkasan tiket`

### Task 3: Baris fakta di header detail tiket

**Files:**
- Create: `apps/client/src/components/portal/TicketFacts.tsx`
- Test: `apps/client/src/components/portal/TicketFacts.test.tsx`
- Modify: `apps/client/src/app/portal/tickets/[id]/page.tsx` (tipe `Ticket` tambah `closed_at?: string | null; closed_by_name?: string | null`; render `<TicketFacts …/>` di bawah `Ticket #…`)

**Interfaces:**
- Consumes: `ticketFacts`, `TicketFact` (Task 2).
- Produces: `export function TicketFacts({ facts }: { facts: TicketFact[] })` — satu `<p>` teks kecil abu-abu, fakta dipisah ` · `, `value` dan `by` ditebalkan, `oleh` di antaranya; tidak merender apa pun kalau `facts` kosong.
- Page: `const facts = useMemo(() => ticket ? ticketFacts({ status, created_at, creator_name: ticket.creator?.name, closed_at, closed_by_name }, comments, isInternal(meUser), new Date(), fmtDate) : [], [ticket, comments, meUser])`.

- [ ] **Step 1: Test gagal** — render dua fakta → teks berisi `Dibuat`, `oleh`, nama, `·`; fakta kosong → container kosong.
- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi komponen + sambungkan di page.**
- [ ] **Step 4: Vitest penuh + tsc + eslint file baru.**
- [ ] **Step 5: Commit** — `feat(web): baris ringkasan di header detail tiket`
