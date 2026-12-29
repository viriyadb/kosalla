# Revisi pasca-E2E Tahap 4 — Admin · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pengaman saat Admin mengubah data yang memengaruhi tiket: B5, B7, B9 (a/b/c), B11, B12.

**Architecture:** Perubahan di `AdminProjectController`, `AdminUserController`, `MentionService`, `PortalSlaController` + dua migrasi (audit CEO, riwayat pengaturan SLA). FE: dialog proyek, panel status akun, `CeoToggle`, `SlaSettingsForm`, `DashboardOverview`.

**Tech Stack:** Laravel 12 PHPUnit (`kosalla_test_revisi`), Next.js 16 + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-revisi-pasca-e2e-design.md` (Tahap 4)

## Global Constraints

- Tiket lama tidak diubah kecuali oleh aksi Admin yang eksplisit (ganti/lepas PM, pindahkan pelapor, tutup tiket akun nonaktif); setiap perubahan tiket tercatat di `ticket_events`.
- Migrasi: `2026_12_10_000001_add_ceo_audit_to_users_table` (B9a) dan `2026_12_10_000003_create_sla_setting_changes_table` (B12). Total revisi = 3 migrasi (SPEC menyebut 2; kolom B3 dibuat terpisah di tahap 3). Setelah membuat migrasi: `trev.sh migrate` + migrasi DB lokal dev.
- Teks Indonesia sesuai mockup canvas XYjb5weF4J2FR2ijfjLKhn.
- Tanpa `window.confirm` di FE (dialog bawaan memblokir otomasi browser); konfirmasi pakai UI di halaman.
- Test API `bash <scratchpad>/trev.sh test --filter <Nama>` (baseline 743); web `NODE_OPTIONS=--no-experimental-webstorage npx vitest run <file>` (baseline 510); `npx tsc --noEmit -p .`.
- Commit identitas git user, tanpa atribusi Claude, tidak di-push.

## Review Focus

- B5: PM diganti ke PM yang sama (tidak berubah) → tidak ada event/lonceng baru. Test di Task 1.
- B7: rekan pengganti dari organisasi lain / nonaktif / dirinya sendiri → 422, tidak ada yang berubah (transaksi). Test di Task 2.
- B7: customer tanpa tiket terbuka → alur lama (cukup alasan), `ticket_action` tidak wajib. Test di Task 2.
- B9b: user yang sedang PM proyek aktif dicentang CEO → 422; proyek nonaktif tidak menghalangi. Test di Task 3.
- B12: simpan tanpa perubahan apa pun → tidak ada baris riwayat. Test di Task 5.

---

### Task 1: B5 — ganti / lepas PM proyek

**Files:**
- Modify: `kosalla-api/app/Services/Assignment/TicketAssignmentService.php` (ekstrak routing produk dari `assignOnCreate` ke method publik), `kosalla-api/app/Http/Controllers/Api/AdminProjectController.php` (`update`, `payload`), `apps/client/src/lib/projects.ts` (tipe), `apps/client/src/components/admin/AdminProjectsManager.tsx` (peringatan di dialog)
- Test: `kosalla-api/tests/Feature/Penugasan/AdminProjectTest.php` (tambah), `apps/client/src/components/admin/AdminProjectsManager.test.tsx` (tambah)

**Interfaces:**
- Produces: `TicketAssignmentService::routeByProduct(Ticket $ticket, ?string $note): ?PicPickResult` — divisi dari produk (`resolveTeamGroup`), event `distributed` (note), lalu `autoAssign`; tanpa divisi → null (tiket tetap tanpa divisi). `assignOnCreate` memakainya (perilaku sama). Payload proyek + `waiting_count:int` (tiket antrean: proyek ini, tanpa divisi & PIC, belum closed). Respons `update` + `moved_tickets:int`.
- PM lama → PM baru: tiap tiket antrean dicatat `pm_queued` (to_user = PM baru, note `PM proyek diganti dari {lama}`) → lonceng ke PM baru (observer).
- PM → tanpa PM: tiap tiket antrean `routeByProduct(note: 'PM proyek dilepas')`.

- [ ] **Step 1: Test gagal** — API: ganti PM dengan 2 tiket antrean → 2 event `pm_queued` ke PM baru + lonceng `pm_queued` PM baru, `moved_tickets=2`; lepas PM → tiket dapat `team_group_id` divisi produk + PIC, event `distributed` note `PM proyek dilepas`; PM sama → 0 event baru; payload index punya `waiting_count`. FE: dialog proyek dengan `waiting_count: 1`, ubah PM → teks `1 tiket masih menunggu distribusi di proyek ini.`; pilih "Tanpa PM" → teks `diarahkan ke divisi produknya`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** (dalam `DB::transaction` yang sama dengan update proyek; routing dilakukan setelah commit perubahan PM).
- [ ] **Step 4: Jalankan** `--filter "AdminProject|AssignOnCreate|PmDistribution|PmReminder"` + test FE + tsc → PASS.
- [ ] **Step 5: Commit** `"Ganti PM: antrean pindah ke PM baru, lepas PM: tiket ke divisi produk (B5)"`

---

### Task 2: B7 — nonaktifkan customer yang masih punya tiket terbuka

**Files:**
- Modify: `kosalla-api/app/Models/TicketEvent.php` (`REPORTER_CHANGED = 'reporter_changed'`), `kosalla-api/app/Services/TicketHistoryService.php` (judul staf & customer), `kosalla-api/app/Http/Controllers/Api/AdminUserController.php` (`openTickets`, `deactivate`), `kosalla-api/routes/api.php` (`GET admin/users/{user}/open-tickets`), `apps/client/src/lib/users.ts`, `apps/client/src/components/admin/AccountStatusPanel.tsx`
- Test: `kosalla-api/tests/Feature/Account/DeactivateAccountTest.php` (tambah), `apps/client/src/components/admin/AccountStatusPanel.test.tsx` (tambah)

**Interfaces:**
- Produces: `GET admin/users/{user}/open-tickets` → `{count:int, colleagues: [{id,name,email}]}` (rekan aktif custstaff satu organisasi, bukan dirinya; untuk non-customer `count` dihitung tetap 0 dan colleagues kosong). `deactivate` menerima `ticket_action: 'move'|'close'`, `new_reporter_id`. Customer (role 3) dengan tiket terbuka tanpa `ticket_action` → 422 `Akun ini masih punya {n} tiket terbuka. Pilih: pindahkan pelapor atau tutup tiketnya.`; `move` + rekan tidak sah → 422 `Pilih rekan aktif dari organisasi yang sama.`.
  - `move`: `tickets.created_by` = rekan; event `reporter_changed` (actor admin, from_user, to_user, note alasan). Riwayat staf: `Pelapor dipindah: A → B`; customer (masuk CUSTOMER_TYPES): `Pelapor kini {B}`.
  - `close`: tiap tiket `status=closed`, `closed_at=now`, `closed_by=admin`, event `closed` (actor admin, note `Ditutup karena akun pelapor dinonaktifkan: {alasan}`, meta `as=superadmin`). Tanpa email massal.
  - Semua dalam satu transaksi bersama penonaktifan.
- FE `AccountStatusPanel` untuk customer: muat `open-tickets` saat panel nonaktif dibuka; bila `count>0` tampilkan kotak merah + radio `Pindahkan pelapor ke rekan satu organisasi` (dropdown rekan) / `Tutup semua tiketnya dengan catatan`; tombol `Pindahkan & nonaktifkan` / `Tutup & nonaktifkan`.

- [ ] **Step 1: Test gagal** — API: tanpa `ticket_action` → 422 + pesan; `move` → created_by pindah, event + riwayat staf/customer benar, akun nonaktif; `close` → semua tiket closed + event note; rekan org lain / nonaktif / diri sendiri → 422 dan tidak ada perubahan; customer tanpa tiket terbuka → 200 dengan alasan saja; `open-tickets` mengembalikan count + rekan. FE: count 11 → kotak + radio; pilih rekan → `deactivateUser` dipanggil dengan `{reason, ticket_action:'move', new_reporter_id}`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** (`deactivateUser(id, reason, extra?)` di `lib/users.ts`).
- [ ] **Step 4: Jalankan** `--filter "DeactivateAccount|TicketHistory"` + test FE + tsc → PASS.
- [ ] **Step 5: Commit** `"Nonaktifkan customer: pindahkan pelapor atau tutup tiket terbukanya (B7)"`

---

### Task 3: B9 — role CEO: konfirmasi + catatan, bukan PM, label di @

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_10_000001_add_ceo_audit_to_users_table.php`
- Modify: `kosalla-api/app/Models/User.php` (casts), `kosalla-api/app/Http/Controllers/Api/AdminUserController.php` (`store`, `update`, payload), `kosalla-api/app/Http/Controllers/Api/AdminProjectController.php` (validasi PM), `kosalla-api/app/Services/Mention/MentionService.php` (label superadmin), `apps/client/src/components/admin/CeoToggle.tsx`, `apps/client/src/lib/projects.ts` (filter calon PM)
- Test: `kosalla-api/tests/Feature/Penugasan/CeoRoleTest.php` (tambah), `apps/client/src/components/admin/CeoToggle.test.tsx`, `apps/client/src/lib/projects.test.ts`

**Interfaces:**
- Produces: kolom `users.ceo_changed_by` (fk users nullOnDelete), `users.ceo_changed_at`; diisi hanya bila nilai `is_ceo` berubah. Payload user (show/update/index) + `ceo_changed_by_name`, `ceo_changed_at`.
- Validasi: PM proyek tidak boleh CEO → 422 `CEO tidak bisa menjadi PM proyek.`; mencentang CEO pada PM proyek aktif → 422 `Masih menjadi PM proyek {nama}. Ganti PM dulu.`
- Kandidat mention superadmin: `team = 'Admin · hanya email'` (FE sudah menampilkan `team`).
- FE `CeoToggle`: klik centang → kotak konfirmasi di bawahnya (`Jadikan {nama} sebagai CEO?` + penjelasan mockup, tombol `Batal` / `Ya, jadikan CEO`; mencabut: `Cabut role CEO dari {nama}?` / `Ya, cabut`); baru menyimpan setelah konfirmasi; di bawah centang `Diaktifkan oleh {nama} · {tanggal}` / `Dicabut oleh …`.
- FE `getProjectFormOptions`: calon PM membuang `is_ceo`.

- [ ] **Step 1: Test gagal** — API: update is_ceo false→true mengisi kolom audit + payload nama; update tanpa perubahan is_ceo tidak mengubah audit; proyek dengan PM CEO → 422; centang CEO pada PM proyek aktif → 422, proyek nonaktif → 200; kandidat mention superadmin ber-`team` `Admin · hanya email`. FE: CeoToggle tidak memanggil `updateUser` sebelum `Ya, jadikan CEO`; menampilkan `Diaktifkan oleh`; Batal tidak menyimpan; calon PM tanpa CEO.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** + `trev.sh migrate` + migrasi DB lokal.
- [ ] **Step 4: Jalankan** `--filter "CeoRole|AdminProject|Mention|AdminUser"` + test FE + tsc → PASS.
- [ ] **Step 5: Commit** `"Role CEO: konfirmasi dan catatan, bukan PM, superadmin hanya email di mention (B9)"`

---

### Task 4: B11 — label kotak Dashboard

**Files:**
- Modify: `apps/client/src/components/admin/DashboardOverview.tsx` (~279–286)
- Test: `apps/client/src/components/admin/DashboardOverview.test.tsx` (baru; render dengan data minimal dari fetch yang di-mock bila memungkinkan, jika komponen terlalu terikat data → ekstrak `ResolutionTimeCard({avgMs, targetHours, slaPct})` dan tes komponen itu)

- [ ] **Step 1: Test gagal** — judul `Waktu penyelesaian rata-rata (target 4 jam)`; tidak ada teks `SLA` di kartu itu.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** — judul `Waktu penyelesaian rata-rata (target {targetHours} jam)`, keterangan `Dari tiket dibuat sampai ditutup`, label progres `{pct}% selesai dalam target`.
- [ ] **Step 4: Jalankan** → PASS + tsc.
- [ ] **Step 5: Commit** `"Dashboard: label waktu penyelesaian tanpa kata SLA (B11)"`

---

### Task 5: B12 — riwayat perubahan pengaturan SLA

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_10_000003_create_sla_setting_changes_table.php`, `kosalla-api/app/Models/SlaSettingChange.php`
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalSlaController.php` (`updateSettings`, `settingsPayload`), `apps/client/src/lib/sla.ts`, `apps/client/src/components/portal/SlaSettingsForm.tsx`
- Test: `kosalla-api/tests/Feature/Penugasan/SlaSettingHistoryTest.php` (baru), `apps/client/src/components/portal/SlaSettingsForm.test.tsx`

**Interfaces:**
- Produces: tabel `sla_setting_changes` (id, `changed_by` fk users nullOnDelete, `changes` json list `{label, from, to}`, timestamps). `SlaSettingChange::describe(array $before, array $after): array` → kalimat per bidang yang berubah:
  - `Target Viriya: 4 jam → 8 jam`, `Target customer: 3 hari → 5 hari`
  - `Cara menghitung: Jam kerja → 24 jam`
  - `Hari kerja: Sen–Jum → Sen–Sab` (pakai label hari `SlaSetting`), `Jam kerja: 08.00–17.00 → 09.00–17.00`
  - `Hari libur: 2 → 3 tanggal`, `Pengingat: 1 → 2 hari kerja`
- Payload pengaturan + `updated_by_name`, `history: [{at, by, changes:[string]}]` (5 terbaru).
- FE: di atas form `Terakhir diubah oleh {nama} · {tanggal}`; di bawah `Riwayat perubahan` (daftar, kosong → tidak tampil).

- [ ] **Step 1: Test gagal** — ubah target Viriya + jam mulai → 1 baris riwayat dengan 2 kalimat; simpan tanpa perubahan → tidak ada baris; GET mengembalikan `updated_by_name` + maks 5 riwayat terbaru; CEO bisa membaca riwayat. FE: menampilkan `Terakhir diubah oleh Admin Uji` dan kalimat riwayat.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** + `trev.sh migrate` + migrasi DB lokal.
- [ ] **Step 4: Jalankan** `--filter "SlaSettingHistory|SlaTwoWay|HoldReminder"` + test FE + tsc; lalu suite penuh API + web.
- [ ] **Step 5: Commit** `"Riwayat perubahan pengaturan SLA (B12)"`

---

## Selesai tahap 4
- Suite API + web hijau, tsc bersih; ledger + memori; lanjut PLAN tahap 5 (B13 riwayat, R3 lampiran privat).
