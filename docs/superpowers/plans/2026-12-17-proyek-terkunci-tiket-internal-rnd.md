# Proyek terkunci & Tiket Internal RND — Implementation Plan

> **Eksekusi:** INLINE oleh Claude (permintaan user, tanpa subagent), task demi task. Langkah memakai checkbox (`- [ ]`).

**Goal:** (A) kolom Proyek di Create Ticket customer otomatis/dikunci/wajib sesuai jumlah proyek aktif organisasi, ditegakkan server; (B) staf Viriya membuat Tiket Internal bug produk Viriya ke satu tim tujuan (RND), PIC otomatis, tak terlihat customer.

**Architecture:** Tiket internal = baris `tickets` dengan `is_internal = true`, disembunyikan dari semua query Eloquent biasa lewat global scope; route binding `{ticket}` tetap menemukan tiket internal dan akses diputuskan `TicketAccessService::canView`. Tim tujuan = Team Group bertanda `is_internal_target`; produk Viriya = Master Product bertanda `is_internal_product`. Penugasan memakai `TicketAssignmentService::autoAssign` yang ada.

**Tech Stack:** Laravel 12 / PHP 8.4 (PHPUnit, Postgres uji :54329), Next.js 16 / React 19 (Vitest).

**Spec:** `docs/superpowers/specs/2026-12-17-proyek-terkunci-tiket-internal-rnd-design.md` · Mockup: https://claude.ai/artifact/AsiFf5LeehsJsAVwPdgK5W

## Global Constraints
- Nomor tiket internal: `INT-{YYYYMMDD}-{NNNN}` (urut per hari, global).
- Tidak ada nama "RND" di kode; tujuan dari Team Group `is_internal_target = true` (maksimal satu aktif).
- Customer (role 3) tidak pernah melihat/mengakses tiket internal (404/403), tak muncul di angka mana pun.
- Pesan 422 proyek (kolom `project_id`): "Pilih proyek untuk tiket ini."
- Pesan tim tujuan belum diatur: "Tim tujuan tiket internal belum diatur Admin."
- Teks kunci A1: "Organisasi Anda punya satu proyek, jadi tiket otomatis masuk ke proyek ini dan tidak bisa diganti."
- Commit identitas user, tanpa atribusi Claude; tidak push.
- Test API: `$SP/tg4.sh`-style runner tidak berlaku di sini — pakai `php artisan test` dengan `kosalla-test-pg` :54329 (memori kosalla-local-test-setup). Web: `NODE_OPTIONS=--no-experimental-webstorage pnpm -C apps/client exec vitest run`.

## Review Focus
1. Endpoint bersama `{ticket}` (komentar, lampiran, tutup, status, ganti PIC, riwayat, PDF) dibuka customer pada ID tiket internal → harus 403/404, bukan data bocor. (Task 2 & 6)
2. Staf yang timnya ter-attach ke organisasi Viriya TIDAK boleh melihat tiket internal di daftar "Tickets" biasa walau `canView` organisasi lolos. (Task 1 & 5)
3. Organisasi customer kirim `project_id` milik organisasi lain/proyek nonaktif → 422 (bukan diterima). (Task 7)
4. Admin menandai dua Team Group sebagai tujuan internal → yang lama otomatis dilepas (tetap satu). (Task 4)
5. Tim tujuan tanpa anggota tersedia → tiket tetap dibuat dan "menunggu PIC" (aturan PicPicker), tidak error. (Task 3)

---

### Task 1: Skema + global scope tiket internal

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_17_000001_add_internal_ticket_columns.php`
- Create: `kosalla-api/app/Models/Scopes/ExcludeInternalTickets.php`
- Modify: `kosalla-api/app/Models/Ticket.php`, `MasterProduct.php`, `TeamGroup.php`
- Test: `kosalla-api/tests/Feature/Internal/InternalScopeTest.php`

**Interfaces:**
- Produces: kolom `tickets.is_internal` (bool, default false, index), `tickets.master_product_id` (nullable FK master_products), `master_products.is_internal_product` (bool default false), `team_groups.is_internal_target` (bool default false). `Ticket::scopeInternal($q)` (tanpa global scope, `is_internal = true`). `Ticket::resolveRouteBinding()` mengabaikan `ExcludeInternalTickets`.

- [ ] Step 1: Test `test_tiket_internal_tidak_muncul_di_query_biasa` — buat 1 tiket biasa + 1 `is_internal=true`; `Ticket::count() === 1`, `Ticket::internal()->count() === 1`.
- [ ] Step 2: Test `test_route_binding_menemukan_tiket_internal` — superadmin `GET /api/portal/tickets/{idInternal}` → 200.
- [ ] Step 3: Jalankan → FAIL (kolom belum ada).
- [ ] Step 4: Migrasi + global scope (`apply`: `where($model->qualifyColumn('is_internal'), false)`) + `scopeInternal` + `resolveRouteBinding` (`withoutGlobalScope(ExcludeInternalTickets::class)`), casts boolean, fillable.
- [ ] Step 5: Jalankan test Internal + seluruh suite → PASS (tidak ada regresi).
- [ ] Step 6: Commit `feat(api): kolom & scope tiket internal`.

### Task 2: Aturan akses tiket internal

**Files:** Modify `kosalla-api/app/Services/TicketAccessService.php` · Test `tests/Feature/Internal/InternalAccessTest.php`

**Interfaces:** Produces `TicketAccessService::canViewInternal(User $user, Ticket $ticket): bool`; `canView` memanggilnya bila `$ticket->is_internal`. Juga `internalTeamIds(User $user): array<int>` (Team Group aktif user).

- [ ] Step 1: Test: superadmin true; pelapor true; rekan satu Team Group pelapor true; anggota tim tujuan true; staf lain (tim berbeda, walau tim ter-attach ke organisasi Viriya) false; CEO false; customer false.
- [ ] Step 2: FAIL. Step 3: implement (divisi pelapor = Team Group aktif `created_by`; tim tujuan = `ticket.team_group_id`). Step 4: PASS. Step 5: Commit `feat(api): akses tiket internal`.

### Task 3: Layanan pembuatan tiket internal

**Files:** Create `kosalla-api/app/Services/Internal/InternalTicketService.php`, `InternalTargetMissing.php` (exception) · Test `tests/Feature/Internal/InternalTicketServiceTest.php`

**Interfaces:**
- Consumes: `TicketAssignmentService::autoAssign(Ticket, string $source)`, `TicketEvent::record`.
- Produces: `InternalTicketService::target(): ?TeamGroup` (aktif & `is_internal_target`), `InternalTicketService::create(User $reporter, array{master_product_id:int,subject:string,description_html:string,priority:string} $data): Ticket` (dalam transaksi; `organization_id` = org pelapor; `team_group_id` = target; nomor `INT-…`; event CREATED + DISTRIBUTED; lalu `autoAssign(..., SOURCE_CREATE)`); lempar `InternalTargetMissing` bila target null.

- [ ] Step 1: Test nomor `INT-20261217-0001` lalu `-0002` di hari sama (Carbon::setTestNow).
- [ ] Step 2: Test PIC otomatis anggota tim tujuan; tim tujuan tanpa anggota tersedia → tiket dibuat, `assigned_to` null, `assignment_waiting_since` terisi.
- [ ] Step 3: Test target belum diatur → `InternalTargetMissing`. Test produk bukan `is_internal_product` → `ValidationException` kolom `master_product_id`.
- [ ] Step 4: FAIL → implement → PASS. Step 5: Commit `feat(api): layanan tiket internal`.

### Task 4: Pengaturan Admin (produk internal & tim tujuan)

**Files:** Modify `MasterProductController.php`, `TeamGroupController.php` (validasi + simpan flag) · Modify web `apps/client/src/app/admin/master-products/*`, `apps/client/src/app/admin/team-groups/*` (checkbox "Produk internal Viriya", "Tim tujuan tiket internal") · Test `tests/Feature/Internal/InternalAdminFlagsTest.php`

- [ ] Step 1: Test simpan `is_internal_product`; menandai Team Group B `is_internal_target=true` saat A sudah true → A jadi false (transaksi).
- [ ] Step 2: FAIL → implement → PASS; tambah checkbox + label di form admin (ikuti pola field boolean `is_active` di file yang sama); vitest file terkait hijau.
- [ ] Step 3: Commit `feat(admin): tandai produk internal & tim tujuan tiket internal`.

### Task 5: API Tiket Internal + pengecualian angka customer

**Files:** Create `kosalla-api/app/Http/Controllers/Api/PortalInternalTicketController.php`; Modify `routes/api.php` (grup portal, `master_role:viriyastaff,superadmin`), `app/Services/TicketStatsService.php:85` (raw query + `where('is_internal', false)`) · Test `tests/Feature/Internal/InternalTicketApiTest.php`

**Interfaces:** `GET /api/portal/internal-tickets/options` → `{target_team: {id,name}|null, products: [{id,name}]}`; `GET /api/portal/internal-tickets?scope=mine|division` → paginasi `{data:[{id,ticket_number,subject,product_name,assignee_name,status,updated_at}]}`; `POST /api/portal/internal-tickets` (`master_product_id`, `subject`, `description_html`, `priority`, `files[]` opsional — pakai alur lampiran yang sama dengan store tiket biasa) → 201 `{id,ticket_number}`; target hilang → 422 pesan Global Constraints.

- [ ] Step 1: Test customer → 403 di ketiga endpoint; staf membuat → 201 `INT-…`; `scope=division` menampilkan tiket rekan satu Team Group, tidak menampilkan tim lain; staf tanpa Team Group `scope=division` → kosong.
- [ ] Step 2: Test tiket internal TIDAK muncul di `GET /api/portal/tickets`, `/api/portal/my-tickets`, `/api/admin/ticket-stats`, dashboard stats (staf yang timnya ter-attach org Viriya).
- [ ] Step 3: FAIL → implement → PASS → Commit `feat(api): endpoint tiket internal`.

### Task 6: Endpoint bersama untuk tiket internal

**Files:** Periksa/ubah controller yang mengambil tiket tanpa route binding (mis. `PortalTicketHistoryController`, `TicketPdfController`, `PortalMyTicketsController`, `PortalInboxController`) bila memakai `Ticket::find` → gunakan binding atau `withoutGlobalScope` + `canView` · Test `tests/Feature/Internal/InternalSharedEndpointsTest.php`

- [ ] Step 1: Test anggota tim tujuan: lihat detail, balas komentar, unggah/unduh lampiran, riwayat → 200; Lead tim tujuan ganti PIC & tutup → 200; pelapor dapat lonceng + email (Mail::fake/Notification::fake) saat dibalas; customer di semua endpoint itu → 403/404.
- [ ] Step 2: FAIL → perbaiki titik yang gagal → PASS → seluruh suite API hijau → Commit `fix(api): endpoint bersama menghormati tiket internal`.

### Task 7: Proyek ditegakkan server (Fitur A)

**Files:** Create `kosalla-api/app/Services/TicketProjectResolver.php`; Modify `PortalTicketController::store` (ganti blok proyek ~baris 207–222) · Test `tests/Feature/Ticket/ProjectLockTest.php`

**Interfaces:** `TicketProjectResolver::resolve(int $orgId, ?int $projectId): ?Project` — 0 proyek aktif → null (abaikan input); 1 → proyek itu (input kosong diisi; input lain → 422); 2+ → wajib salah satu (kosong/lain → 422). 422 = `ValidationException::withMessages(['project_id' => 'Pilih proyek untuk tiket ini.'])`.

- [ ] Step 1: Test empat kasus di atas + proyek nonaktif/organisasi lain → 422.
- [ ] Step 2: FAIL → implement → PASS → Commit `feat(api): proyek wajib sesuai jumlah proyek aktif organisasi`.

### Task 8: Form Create Ticket customer (Fitur A, web)

**Files:** Modify `apps/client/src/components/portal/ProjectSelect.tsx`, `apps/client/src/app/portal/tickets/new/page.tsx` · Test `ProjectSelect.test.tsx`

- [ ] Step 1: Test: 1 proyek → tampil terkunci (disabled) dengan teks kunci A1 dan `onChange(id)` dipanggil saat mount; 2 proyek → tanpa opsi "Tanpa proyek", wajib (submit tanpa pilihan menampilkan error kolom); 0 → tetap "Tanpa proyek".
- [ ] Step 2: FAIL → implement → PASS → `tsc --noEmit` bersih → Commit `feat(web): kolom proyek terkunci/wajib`.

### Task 9: Halaman Tiket Internal (web)

**Files:** Create `apps/client/src/lib/internal-tickets.ts`, `apps/client/src/app/portal/internal-tickets/page.tsx` (B1), `apps/client/src/app/portal/internal-tickets/new/page.tsx` (B2); Modify `PortalShell.tsx` (menu "Tiket Internal" untuk role 1–2), detail `apps/client/src/app/portal/tickets/[id]/page.tsx` (bila `is_internal`: tampil "Divisi pelapor", "Tim tujuan", sembunyikan blok khusus customer/SLA customer) · Test vitest untuk lib + halaman daftar/form.

- [ ] Step 1: Test lib memanggil endpoint Task 5; form menonaktifkan tombol + teks bila `target_team` null; daftar menampilkan dua tab.
- [ ] Step 2: FAIL → implement mengikuti mockup B1–B3 → PASS → `tsc` bersih → Commit `feat(web): menu & halaman tiket internal`.

### Task 10: Uji browser + ledger

- [ ] Data uji: tandai satu Team Group (buat "Tim RND Uji") `is_internal_target`, produk "SATI" `is_internal_product`, beberapa staf di Sol&Dev & RND.
- [ ] Claude in Chrome inline: alur A1/A2/A0; alur B (Sol&Dev buat → RND PIC otomatis → balas → pelapor dapat lonceng → Lead RND ganti PIC & tutup); customer coba buka URL tiket internal → ditolak.
- [ ] Ledger `.superpowers/sdd/progress.md` + memori.
