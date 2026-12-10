# Revisi pasca-E2E Tahap 2 — Tampilan & bug kecil · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merapikan tampilan dan bahasa (F2, T1–T4, T6–T15) tanpa mengubah aturan bisnis.

**Architecture:** Sebagian besar perubahan FE (Next.js) dengan helper kecil di `src/lib` yang dites Vitest; dua perubahan API kecil (T13 subjek, T14 endpoint baca per tiket) dan satu perubahan sesi (T15).

**Tech Stack:** Next.js 16 / React 19, Vitest + Testing Library, Laravel 12 PHPUnit.

**Spec:** `docs/superpowers/specs/2026-12-10-revisi-pasca-e2e-design.md` (Tahap 2) · mockup https://claude.ai/artifact/XYjb5weF4J2FR2ijfjLKhn

## Global Constraints

- Semua teks tampil berbahasa Indonesia; label prioritas: low→Rendah, normal→Normal, medium→Sedang, high→Tinggi, urgent→Mendesak (sama dengan `EmailFormat::PRIORITY`).
- Breakpoint HP = di bawah `md` (768px). Tabel tetap untuk `md` ke atas.
- Gaya admin kit (`components/admin/ui.tsx`): `StatCard`, `SectionCard`, `adminPrimaryBtn`, `adminGhostBtn`.
- Test web: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <file>` (baseline 470 hijau); typecheck `npx tsc --noEmit -p .`; lint file yang diubah `npx eslint <files>`.
- Test API: `bash <scratchpad>/trev.sh test --filter <Nama>` (baseline 709 hijau).
- Commit pakai identitas git user, tanpa atribusi Claude; tidak di-push.

## Review Focus

- Respons 422 tanpa objek `errors` (mis. pesan bisnis saja) → form Contracts tetap menampilkan pesan umum di dekat tombol. Test di Task 1.
- Nilai prioritas tak dikenal / null → tampil apa adanya (huruf awal besar) atau "-", tidak crash. Test di Task 2.
- Tiket tanpa lonceng untuk user saat dibuka → endpoint baca tetap 200 dengan `unread` benar, tidak menandai lonceng tiket lain. Test di Task 9.
- Token akun yang dinonaktifkan lalu diaktifkan lagi → token lama tidak hidup kembali. Test di Task 10.
- Lebar 390px: kartu tiket menampilkan subjek panjang utuh (wrap) tanpa scroll samping. Test render (kelas `md:hidden` + subjek utuh) di Task 4.

---

### Task 1: F2 — error form Contracts di dekat kolom/tombol

**Files:**
- Modify: `apps/client/src/lib/api.ts` (apiFetch melempar error ber-`status` + `errors`), `apps/client/src/lib/http-error.ts` (helper), `apps/client/src/app/admin/contracts/page.tsx`
- Test: `apps/client/src/lib/http-error.test.ts`, `apps/client/src/lib/api.test.ts`

**Interfaces:**
- Produces: `apiFetch` melempar `Error` dengan properti tambahan `status: number` dan `errors?: Record<string,string[]>` (tetap `instanceof Error`, `message` tidak berubah). `fieldErrors(e: unknown): Record<string,string>` di `http-error.ts` → pesan pertama per field, `{}` bila tidak ada.

- [ ] **Step 1: Test gagal** — `http-error.test.ts`: `fieldErrors(Object.assign(new Error("x"), { errors: { contract_number: ["Nomor kontrak sudah dipakai."], end_date: ["a","b"] } }))` → `{ contract_number: "Nomor kontrak sudah dipakai.", end_date: "a" }`; `fieldErrors(new Error("x"))` → `{}`; `fieldErrors("str")` → `{}`. `api.test.ts`: fetch mock 422 `{message:"…", errors:{name:["Wajib."]}}` → error tertangkap punya `status === 422` dan `errors.name[0] === "Wajib."`.
- [ ] **Step 2: Jalankan** kedua file → FAIL.
- [ ] **Step 3: Implementasi** `apiFetch` (`Object.assign(new Error(msg), { status: res.status, errors })`) + `fieldErrors`. Halaman Contracts: state `createErrs: Record<string,string>` dan `createErr: string` terpisah dari `err` global; validasi lokal dan error server dari `onCreate` mengisi keduanya; pesan per field tampil `text-xs text-rose-700` di bawah input terkait (organization_id, contract_number, start_date, end_date, reminder_days_before_end, notes) + border merah; `createErr` tampil tepat di atas tombol Create; setelah gagal, `scrollIntoView({block:"center"})` ke error pertama (field) atau ke pesan umum.
- [ ] **Step 4: Jalankan** test + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Form Contracts: pesan error di dekat kolom dan tombol (F2)"`

---

### Task 2: T1 — label prioritas Indonesia

**Files:**
- Create: `apps/client/src/lib/priority.ts`; Test: `apps/client/src/lib/priority.test.ts`
- Modify: `components/portal/MyTicketsTable.tsx`, `components/portal/DistributionBoard.tsx`, `components/portal/AvailabilityBoard.tsx` (2 tempat), `app/portal/tickets/page.tsx` (~483), `app/portal/tickets/[id]/page.tsx` (~475)
- Test: `MyTicketsTable.test.tsx`, `DistributionBoard.test.tsx` (sesuaikan teks "high" → "Tinggi")

**Interfaces:**
- Produces: `priorityLabel(p?: string | null): string` ("-" untuk kosong, nilai asing → huruf pertama besar); `PRIORITY_CLS: Record<string,string>` (high rose, urgent rose, medium amber, normal sky, low slate) — menggantikan dua salinan lokal.

- [ ] **Step 1: Test gagal** — `priority.test.ts`: `priorityLabel("high")==="Tinggi"`, `"HIGH"→"Tinggi"`, `"low"→"Rendah"`, `"normal"→"Normal"`, `"medium"→"Sedang"`, `"urgent"→"Mendesak"`, `null→"-"`, `"critical"→"Critical"`. `MyTicketsTable.test.tsx`: baris priority `high` menampilkan teks `Tinggi`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** helper; ganti semua tampilan mentah di 6 lokasi; hapus `PRIORITY_CLS` lokal.
- [ ] **Step 4: Jalankan** `priority`, `MyTicketsTable`, `DistributionBoard`, `AvailabilityBoard` + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Prioritas tampil Rendah/Normal/Tinggi (T1)"`

---

### Task 3: T2 + T3 — kartu angka 2×2 di HP, sembunyi untuk non-Team Lead

**Files:**
- Modify: `app/portal/availability/page.tsx`, `app/portal/my-tickets/page.tsx`, `app/portal/distribution/page.tsx`, `components/admin/AdminProjectsManager.tsx` (grid kartu)
- Test: `components/portal/AvailabilityPage.test.tsx` (baru; render halaman dengan `getAvailability` di-mock)

- [ ] **Step 1: Test gagal** — `getAvailability` → `[]` ⇒ teks `Anggota divisi` tidak ada; `→ [tim berisi 2 anggota]` ⇒ `Anggota divisi` ada dan pembungkus kartu ber-kelas `grid-cols-2`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** — kartu hanya dirender bila `teams && teams.length > 0` (selama memuat: tetap tampil dengan "…"? tidak — tampilkan setelah data ada); semua grid kartu di 4 halaman: `grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4`.
- [ ] **Step 4: Jalankan** test + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Kartu angka 2x2 di HP; Ketersediaan tanpa kartu untuk non-Team Lead (T2, T3)"`

---

### Task 4: T4 + T6 — tabel jadi kartu di HP

**Files:**
- Modify: `components/portal/MyTicketsTable.tsx`, `components/portal/DistributionBoard.tsx` (antrean + "hari ini"), `components/portal/AvailabilityBoard.tsx` (daftar anggota), `components/admin/AdminProjectsManager.tsx` (tabel proyek)
- Test: file test komponen masing-masing (tambah test)

**Interfaces:**
- Pola: `<table className="hidden w-full md:table">` + `<ul className="divide-y md:hidden">` berisi kartu (nomor mono, subjek `font-semibold break-words`, meta satu baris `text-xs text-slate-500`, pil prioritas/status di kanan atas, tombol aksi full-width di bawah). Data & handler sama dengan baris tabel (tanpa duplikasi logika: ekstrak per komponen fungsi kecil yang dipakai dua tampilan bila perlu).

- [ ] **Step 1: Test gagal** — per komponen: render 1 baris → ada elemen `ul.md\:hidden` (query `container.querySelector("ul.md\\:hidden")`) berisi subjek utuh; tabel ber-kelas `hidden md:table`. DistributionBoard: kartu antrean punya `select` divisi + tombol `Distribusikan`. AdminProjectsManager: kartu punya tombol `Ubah`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** pola di atas pada 4 komponen (MyTicketsTable: kolom Tiket tidak lagi menyempit karena HP memakai kartu — T4).
- [ ] **Step 4: Jalankan** test 4 komponen + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Tabel jadi kartu di HP: Tiket Saya, Distribusi, Ketersediaan, Projects (T4, T6)"`

---

### Task 5: T7 + T8 — istilah Divisi di dialog Lempar, hitungan percakapan

**Files:**
- Modify: `app/portal/tickets/[id]/page.tsx` (dialog Lempar ~1087–1160, tombol ~691, pesan ~592/603; subtitle percakapan ~851), `apps/client/src/lib/comment-tabs.ts`
- Test: `apps/client/src/lib/comment-tabs.test.ts`

**Interfaces:**
- Produces: `conversationSubtitle(comments: {is_internal:boolean}[], showInternal: boolean): string | undefined` → `"3 balasan"`; staf dengan catatan: `"3 balasan · 1 catatan"`; nol balasan dan nol catatan → `undefined`; customer (showInternal=false) tidak pernah menyebut catatan.

- [ ] **Step 1: Test gagal** — `conversationSubtitle([pub,pub,int], true) === "2 balasan · 1 catatan"`; `([pub,int], false) === "1 balasan"`; `([], true) === undefined`; `([int], true) === "0 balasan · 1 catatan"`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** helper; ganti `subtitle`; teks dialog: tombol "Lempar ke Divisi Lain", judul "Lempar Tiket ke Divisi Lain", label "Divisi tujuan", opsi "— Pilih divisi —", "Memuat daftar divisi…", "Tidak ada divisi tujuan yang tersedia.", placeholder "Jelaskan alasan tiket dilempar ke divisi ini…", error "Divisi tujuan wajib dipilih." / "Gagal memuat daftar divisi tujuan.", akhiran "(tanpa Team Lead)" tetap. Cek: `grep -n "[Tt]eam" page.tsx` hanya menyisakan nama variabel/`Team Lead`.
- [ ] **Step 4: Jalankan** test + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Dialog lempar pakai istilah Divisi; hitungan percakapan hanya balasan publik (T7, T8)"`

---

### Task 6: T9 + T10 + T11 — form buat tiket, ©, tombol dialog proyek

**Files:**
- Modify: `app/portal/tickets/new/page.tsx` (~622–643), `app/(auth)/login/login-form.tsx:163`, `components/layout/MainLayout.tsx:53`, `components/admin/AdminProjectsManager.tsx` (~238–250)
- Create: `apps/client/src/lib/copyright.ts`; Test: `apps/client/src/lib/copyright.test.ts`, `components/admin/AdminProjectsManager.test.tsx` (tambah)

**Interfaces:**
- Produces: `copyrightLine(owner: string, now?: Date): string` → `"© 2026 Viriya"` (tahun dari `now`).

- [ ] **Step 1: Test gagal** — `copyrightLine("Viriya", new Date("2027-01-02")) === "© 2027 Viriya"`; AdminProjectsManager dialog: urutan tombol di footer = `["Batal","Simpan"]` dan wadah ber-kelas `justify-end`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** — login: `{copyrightLine("Viriya")}. Solusi Ticketing Terdepan.`; MainLayout: `{copyrightLine("Kosalla")}. Semua hak dilindungi.`; dialog proyek: `flex justify-end gap-2`, Batal (`adminGhostBtn`) lalu Simpan (`adminPrimaryBtn`). Form buat tiket: field berlabel "PIC" berisi kalimat `Dipilih otomatis setelah tiket dikirim.` dalam kotak `min-h-10 py-2` tanpa `truncate` (teks wrap); nama divisi hanya ditampilkan bila user superadmin (role 1) — customer tidak melihat nama divisi (bagian FE B13); produk tanpa divisi → `Tim Viriya akan memilih penanganan tiket ini.`
- [ ] **Step 4: Jalankan** test + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Form buat tiket tanpa nama divisi untuk customer, © tahun berjalan, tombol dialog proyek (T9, T10, T11)"`

---

### Task 7: T12 — Penilaian SLA: error hilang saat diperbaiki, mode terkunci untuk CEO

**Files:**
- Modify: `components/portal/SlaSettingsForm.tsx` (`set()` ~49, fieldset ~104)
- Test: `components/portal/SlaSettingsForm.test.tsx`

- [ ] **Step 1: Test gagal** — setelah save ditolak "Target minimal 1.", mengubah input target → teks error hilang; `can_edit=false` → kedua radio `disabled` dan fieldset ber-kelas `opacity-60`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** — `set()` memanggil `setError("")`; fieldset mode `disabled:opacity-60` + `cursor-not-allowed` saat `ro` (pakai kelas kondisional, bukan hanya varian `disabled:`).
- [ ] **Step 4: Jalankan** → PASS.
- [ ] **Step 5: Commit** `"Pengaturan SLA: error hilang saat diperbaiki, mode terkunci untuk CEO (T12)"`

---

### Task 8: T13 — Distribusi Tiket: error per baris, subjek, kalimat kaki

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalDistributionController.php` (`done_today[].subject`), `apps/client/src/lib/projects.ts` (tipe), `components/portal/DistributionBoard.tsx`
- Test: `kosalla-api/tests/Feature/Penugasan/PmDistributionTest.php` (tambah), `components/portal/DistributionBoard.test.tsx`

- [ ] **Step 1: Test gagal** — API: setelah distribusi, `GET portal/distribution` → `data.done_today.0.subject` = subjek tiket. FE: distribusi baris A gagal (mock reject "Pilih divisi dulu.") → pesan tampil di dalam baris A (`within(rowA)`), tidak di atas tabel; tabel hari ini menampilkan subjek; teks kaki `Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket.` ada.
- [ ] **Step 2: Jalankan** keduanya → FAIL.
- [ ] **Step 3: Implementasi** — API tambah `subject` (ambil kolom `subject` di query `$tickets`); FE state `rowError: Record<number,string>`; pesan sukses tetap di atas; error per baris di bawah kontrol baris (dan di kartu HP); kolom "Subjek" di tabel hari ini; ganti kalimat kaki lama.
- [ ] **Step 4: Jalankan** → PASS.
- [ ] **Step 5: Commit** `"Distribusi Tiket: error per baris, subjek, kalimat kaki (T13)"`

---

### Task 9: T14 — lonceng terbaca saat tiket dibuka

**Files:**
- Modify: `kosalla-api/routes/api.php` (`POST portal/inbox/ticket/{ticket}/read` di grup inbox), `kosalla-api/app/Http/Controllers/Api/PortalInboxController.php`, `apps/client/src/lib/inbox.ts`, `app/portal/tickets/[id]/page.tsx`, `components/portal/NotificationBell.tsx`
- Test: `kosalla-api/tests/Feature/Portal/InboxTicketReadTest.php` (baru), `apps/client/src/lib/inbox.test.ts`, `components/portal/NotificationBell.test.tsx`

**Interfaces:**
- Produces: API `readTicket(Request, int $ticket)` → `{unread:int}`; menandai terbaca lonceng belum-dibaca user ini dengan `data->ticket_id = $ticket` (bandingkan sebagai string pada kolom json). FE `markTicketRead(ticketId: number): Promise<number>` lalu `window.dispatchEvent(new Event(INBOX_CHANGED))`; `INBOX_CHANGED = "kosalla:inbox-changed"` diekspor dari `lib/inbox.ts`; NotificationBell mendengarkan event itu → `refreshCount()`.

- [ ] **Step 1: Test gagal** — API: user punya 2 lonceng tiket 10 + 1 lonceng tiket 11 → POST tiket 10 → `unread` 1, lonceng tiket 11 tetap belum dibaca, lonceng user lain tidak tersentuh; tiket tanpa lonceng → 200 `unread` sama. FE: `markTicketRead(10)` memanggil `POST /api/portal/inbox/ticket/10/read` dan memancarkan event; NotificationBell memanggil `getUnreadCount` lagi saat event dipancarkan.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi**; detail tiket memanggil `markTicketRead(id)` sekali setelah tiket berhasil dimuat (staf dan customer), kegagalan diabaikan.
- [ ] **Step 4: Jalankan** API + FE → PASS.
- [ ] **Step 5: Commit** `"Lonceng tiket otomatis terbaca saat tiketnya dibuka (T14)"`

---

### Task 10: T15 — pesan akun dinonaktifkan saat sedang login

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/AdminUserController.php` (`deactivate` tidak menghapus token; `activate` menghapus token), `kosalla-api/app/Exceptions/FriendlyApiErrors.php` (cabang `AuthenticationException`), `apps/client/src/app/portal/layout.tsx` (~126), `apps/client/src/app/(auth)/login/login-form.tsx`
- Test: `kosalla-api/tests/Feature/Account/DeactivateAccountTest.php` (ubah assertion token + tambah), `apps/client/src/lib/session-client.test.ts` atau test login baru

**Interfaces:**
- Produces: respons 401 `{message: EnsureUserIsActive::MESSAGE, code: "account_inactive"}` bila bearer token ada di `personal_access_tokens` dan pemiliknya nonaktif; selain itu 401 lama. Konstanta `FriendlyApiErrors::INACTIVE_CODE = 'account_inactive'`. Redirect portal: `/login?reason=inactive`; login-form menampilkan `Akun Anda sudah dinonaktifkan. Hubungi admin perusahaan Anda atau tim Viriya jika ini keliru.` bila `reason=inactive`.

- [ ] **Step 1: Test gagal** — API: customer login (token) → admin menonaktifkan → `GET /api/auth/me` dengan token itu → 401 + `code=account_inactive` + pesan; aktifkan lagi → token lama → 401 tanpa `code`, `tokens()->count()===0`; token acak → 401 tanpa `code`. Ubah test lama: setelah nonaktif `tokens()->count()` boleh > 0 tetapi token ditolak. FE: render login-form dengan `reason=inactive` → teks pesan tampil.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** — `PersonalAccessToken::findToken($request->bearerToken())` di cabang 401; layout portal: bila 401 dan `code==="account_inactive"` → `redirect("/login?reason=inactive")`, selain itu perilaku lama.
- [ ] **Step 4: Jalankan** `--filter "DeactivateAccount|Auth"` + test FE + `tsc` → PASS; lalu seluruh suite API dan web.
- [ ] **Step 5: Commit** `"Akun yang dinonaktifkan saat login melihat pesan nonaktif (T15)"`

---

## Selesai tahap 2
- Suite API dan web hijau, `tsc` bersih, eslint bersih untuk file yang diubah.
- Ledger + memori diperbarui; lanjut PLAN tahap 3.
