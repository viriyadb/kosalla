# Penugasan tahap 1 (Riwayat tiket + PIC otomatis) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiap tiket berdivisi mendapat satu PIC yang dipilih adil oleh sistem, dan setiap perubahan penugasan/penutupan tercatat di riwayat tiket.

**Architecture:** Tabel `ticket_events` + dua kolom `tickets` (`assigned_at`, `assignment_waiting_since`). Logika di `App\Services\Assignment\*` (PicPicker, AvailabilityChecker, TicketAssignmentService) dan `App\Services\TicketHistoryService`. Controller lama (store, transfer, close, status, show, index) memanggil service ini. Command `tickets:assign-waiting` dijadwalkan 10 menit. FE: lib `ticket-assignment.ts` + dua komponen portal dipasang di halaman detail; form tiket baru tidak lagi mengirim `assigned_to`.

**Tech Stack:** Laravel 12 (PHP 8.4, PHPUnit, Postgres test DB `kosalla_test_penugasan`), Next.js 16 / React 19, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-07-penugasan-tahap1-design.md`

## Global Constraints

- Branch lokal `feat/penugasan` di `.worktrees/penugasan`. **Jangan push/PR/merge.** Commit dengan identitas git user; tanpa `Co-Authored-By`, tanpa nama/email Claude/Anthropic, tanpa "Generated with", tanpa emoji. Gaya `feat(api): ...` / `feat(web): ...` / `test(api): ...` berbahasa Indonesia.
- Migrasi baru tanpa FK constraint (kebijakan proyek).
- Teks yang dilihat user berbahasa Indonesia, persis seperti di SPEC.
- Tiket aktif = `status NOT IN ('closed','close')`.
- Perintah test API (scratchpad `tp.sh`, DB `kosalla_test_penugasan`; jangan sentuh DB lain):
  ```bash
  SP=C:/Users/Name/AppData/Local/Temp/claude/C--dev-kosalla-source-windows-20260609-103111-kosalla-app/dc127e09-72cf-4a52-883d-284f606bd88c/scratchpad
  bash $SP/tp.sh migrate          # setelah menambah migrasi
  bash $SP/tp.sh test --filter X  # phpunit -c $SP/phpunit.penugasan.xml
  ```
- Perintah test WEB: `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>`; typecheck `npx tsc --noEmit`.

## Review Focus

1. Pemilihan PIC: beban dihitung lintas divisi/org, seri → paling lama tak dapat tiket (belum pernah = paling lama), seri lagi → id terkecil; anggota nonaktif dan custstaff tidak pernah terpilih.
2. Customer tidak pernah menerima `assignment`, kandidat, alasan ganti PIC, catatan lempar, atau nama divisi dari endpoint mana pun.
3. Sweep tidak menyentuh tiket lama (tanpa `assignment_waiting_since`).
4. Close/ganti PIC: tiket lama tanpa `team_group_id` tetap bisa ditutup Team Lead tim penanganan (fallback `currentHandlingTeamIds`).
5. Email tiket baru: staf hanya PIC; customer tetap broadcast org; tiket tanpa divisi tetap ke tim (perilaku lama).

---

### Task 1: Karakterisasi perilaku sekarang

**Files:** Create `kosalla-api/tests/Feature/Penugasan/CurrentBehaviourTest.php`

- [ ] Test yang lulus di `origin/main` dan mendokumentasikan: (a) store portal menyimpan `assigned_to` dari payload (Team Lead produk) dan `team_group_id` null; (b) email tiket baru dikirim ke semua anggota aktif tim yang di-attach ke org (bukan hanya lead); (c) transfer menimpa `assigned_to` = lead tujuan, `team_group_id` tetap, tanpa catatan di DB; (d) viriyastaff non-PIC bisa menutup tiket; (e) viriyastaff tanpa tim melihat tiket semua org dan bisa membuka detailnya.
- [ ] Jalankan → lulus. Commit `test(api): karakterisasi penugasan, transfer, tutup, email, dan visibilitas tiket sekarang`.
- [ ] Di task berikutnya, tiap test karakterisasi yang perilakunya sengaja diubah dipindah/diubah ke test perilaku baru (bukan dihapus diam-diam).

### Task 2: Tabel riwayat + model + TicketHistoryService

**Files:** Create migrasi `2026_12_07_000001_create_ticket_events_table.php`, `2026_12_07_000002_add_assignment_columns_to_tickets_table.php`, `app/Models/TicketEvent.php`, `app/Services/TicketHistoryService.php`, `tests/Feature/Service/TicketHistoryServiceTest.php`. Modify `app/Models/Ticket.php` (fillable, casts, relasi `events()`).

- [ ] Test dulu: `TicketEvent::record()` menyimpan semua kolom; `TicketHistoryService::forStaff()` merender judul/detail Indonesia untuk tiap tipe (lihat tabel SPEC); `forCustomer()` membuang `distributed`, `pic_waiting`, `transferred` dan mengganti teks `pic_auto`/`pic_changed` jadi "Tiket ditangani X"/"Tiket kini ditangani X" tanpa detail; urut kronologis (created_at, id).
- [ ] Lihat gagal → migrasi + model + service → `tp.sh migrate` → lulus. Commit `feat(api): tabel riwayat tiket dan render timeline staf/customer`.

### Task 3: PicPicker + AvailabilityChecker

**Files:** Create `app/Services/Assignment/AvailabilityChecker.php` (interface), `AlwaysAvailable.php`, `PicPicker.php`, `PicPickResult.php`; bind di `AppServiceProvider`; test `tests/Feature/Service/PicPickerTest.php`.

- [ ] Test dulu: beban paling sedikit menang; beban dihitung lintas divisi & org, closed tidak dihitung; seri → paling lama tidak dapat tiket (dari `ticket_events` `pic_auto`/`pic_changed`), belum pernah = paling lama; seri lagi → id terkecil; Team Lead ikut; anggota `is_active=false` dan custstaff tidak ikut; checker palsu yang menandai orang tidak tersedia → dilewati (`result` "Tidak tersedia"); divisi kosong → `user` null; kalimat `note` sesuai SPEC; snapshot kandidat lengkap.
- [ ] Lihat gagal → implement → lulus. Commit `feat(api): pemilih PIC otomatis dengan titik sambung ketersediaan`.

### Task 4: PIC otomatis saat tiket dibuat + email ke PIC

**Files:** Create `app/Services/Assignment/TicketAssignmentService.php`, test `tests/Feature/Penugasan/AssignOnCreateTest.php`. Modify `PortalTicketController::store`, `TicketController::store`, `NotificationRecipientService` (metode `staffRecipientsForNewTicket`), FE belum.

- [ ] Test dulu: store portal → `team_group_id` = tim produk, `assigned_to` = hasil picker (payload `assigned_to` diabaikan), `assigned_at` terisi, event `created`, `distributed`, `pic_auto` berurutan; divisi tanpa anggota → `assigned_to` null, `assignment_waiting_since` terisi, event `pic_waiting`; produk tanpa tim → hanya `created`; email `TicketCreatedNotification` ke PIC + user org + pembuat, **bukan** anggota tim lain; menunggu → Team Lead divisi; tanpa divisi → anggota tim (perilaku lama). Admin store juga mencatat `created` + auto PIC.
- [ ] Perbarui test karakterisasi (a) dan (b). Lihat gagal → implement → lulus. Commit `feat(api): PIC otomatis dan email ke PIC saat tiket dibuat`.

### Task 5: Endpoint riwayat + data penugasan di detail

**Files:** Create `app/Http/Controllers/Api/PortalTicketHistoryController.php`, test `tests/Feature/Penugasan/TicketHistoryEndpointTest.php`. Modify `PortalTicketController::show` (ekstrak penjaga akses ke `TicketAccessService` agar dipakai ulang), `routes/api.php`.

- [ ] Test dulu: staf dapat semua event; customer org sama dapat versi tersaring; customer org lain 403; `show` mengembalikan `team_group`, `assigned_at`, `assignment` (staf; `null` untuk customer), `can_change_pic`, `can_close`.
- [ ] Lihat gagal → implement → lulus. Commit `feat(api): endpoint riwayat tiket dan info penugasan di detail`.

### Task 6: Ganti PIC oleh Team Lead

**Files:** Create `app/Http/Controllers/Api/PortalTicketPicController.php`, `app/Http/Requests/Ticket/ChangeTicketPicRequest.php`, `app/Notifications/TicketAssignedNotification.php`, `resources/views/emails/ticket-assigned.blade.php`, test `tests/Feature/Penugasan/ChangePicTest.php`. Modify `routes/api.php`, `tests/Feature/Notification/TicketNotificationsTest.php`.

- [ ] Test dulu: Team Lead divisi bisa ganti (event `pic_changed` lengkap, kolom tiket diperbarui, email ke PIC baru & lama); engineer biasa/PIC 403 dengan pesan SPEC; superadmin boleh; reason tidak valid 422; `Lainnya` tanpa note 422; target bukan anggota aktif 422; target sama 422; tiket closed 422; dari menunggu (null) bisa; kandidat endpoint mengembalikan beban dan 403 untuk non-lead; tiket lama tanpa `team_group_id` → lead tim penanganan boleh.
- [ ] Lihat gagal → implement → lulus. Commit `feat(api): ganti PIC oleh Team Lead dengan alasan tercatat`.

### Task 7: Lempar ke divisi lain memilih PIC otomatis

**Files:** Modify `PortalTicketTransferController::transfer`, `tests/Feature/Portal/PortalTicketTransferControllerTest.php`; test baru di `tests/Feature/Penugasan/TransferAssignTest.php`.

- [ ] Test dulu: `team_group_id` → tujuan; event `transferred` (from/to team, note) lalu `pic_auto` (source transfer) di divisi tujuan; PIC = beban paling sedikit di tujuan (bukan selalu lead); email transfer hanya ke PIC baru; tujuan tanpa kandidat tersedia tidak mungkin (lead wajib) tapi checker palsu → menunggu + email ke lead.
- [ ] Perbarui test karakterisasi (c) dan test lama `test_transfer_assigns_ticket_to_target_team_lead`. Lihat gagal → implement → lulus. Commit `feat(api): lempar tiket memilih PIC otomatis di divisi tujuan dan tercatat`.

### Task 8: Tutup hanya PIC/Team Lead + riwayat tutup/buka kembali

**Files:** Modify `TicketCloseController`, `TicketStatusController`, test `tests/Feature/Penugasan/CloseTicketTest.php`, `tests/Feature/Ticket/TicketCloseControllerTest.php`.

- [ ] Test dulu: PIC bisa, Team Lead divisi bisa, superadmin bisa, viriyastaff lain 403 pesan SPEC; event `closed` dengan `meta.as`; sudah closed → 200 tanpa event baru; status endpoint ke closed oleh non-PIC 403; closed → open mencatat `reopened`; status endpoint tidak lagi mengubah `assigned_to`.
- [ ] Perbarui test karakterisasi (d). Lihat gagal → implement → lulus. Commit `feat(api): tutup tiket hanya PIC atau Team Lead dan catat di riwayat`.

### Task 9: Viriyastaff tanpa tim tidak melihat tiket

**Files:** Modify `PortalTicketController::index/show` (lewat `TicketAccessService`), test `tests/Feature/Penugasan/VisibilityTest.php`.

- [ ] Test dulu: tanpa tim → index `total 0`, show 403, history 403; anggota tim nonaktif dihitung "tanpa tim"; dengan tim → tetap dibatasi org yang di-attach; superadmin tetap semua.
- [ ] Perbarui test karakterisasi (e). Lihat gagal → implement → lulus. Commit `feat(api): viriyastaff tanpa tim tidak melihat tiket`.

### Task 10: Sweep tiket menunggu

**Files:** Create `app/Console/Commands/AssignWaitingTickets.php` (atau closure di `routes/console.php`), test `tests/Feature/Penugasan/AssignWaitingSweepTest.php`. Modify `routes/console.php` (schedule 10 menit, withoutOverlapping), `DEPLOY.md` (cron schedule:run).

- [ ] Test dulu: tiket menunggu + anggota tersedia → `pic_auto` (source sweep), kolom menunggu kosong, email `TicketAssignedNotification` ke PIC; tiket lama (`assignment_waiting_since` null, `assigned_to` null) tidak disentuh; tiket closed tidak disentuh; masih tidak ada kandidat → tidak ada event baru; jadwal terdaftar `*/10`.
- [ ] Lihat gagal → implement → lulus. Commit `feat(api): sweep berkala untuk tiket yang menunggu PIC`.

### Task 11: FE lib ticket-assignment

**Files:** Create `apps/client/src/lib/ticket-assignment.ts`, `ticket-assignment.test.ts`.

- [ ] Test dulu: `getTicketHistory` GET `/portal/tickets/{id}/history`; `getPicCandidates`; `changeTicketPic` PATCH body JSON; `PIC_CHANGE_REASONS` urut sesuai SPEC; `assignmentStateLabel` (`auto` → Otomatis, `manual` → Diganti Team Lead, `waiting` → Menunggu PIC, `none` → Belum tercatat); `validatePicChange` (PIC wajib, alasan wajib, Lainnya → catatan wajib).
- [ ] Lihat gagal → implement → lulus + tsc. Commit `feat(web): helper riwayat tiket dan ganti PIC`.

### Task 12: Komponen Riwayat + Penugasan

**Files:** Create `apps/client/src/components/portal/TicketHistory.tsx`, `TicketAssignmentCard.tsx`, test `*.test.tsx`.

- [ ] Test dulu (Testing Library): riwayat merender judul/detail/waktu dan jumlah kejadian, kosong → pesan SPEC; kartu penugasan merender PIC, label mode, alasan, tabel kandidat; tombol Ganti PIC hanya bila `canChangePic`; dialog menolak simpan tanpa alasan / Lainnya tanpa catatan; simpan memanggil `changeTicketPic` lalu `onChanged`.
- [ ] Lihat gagal → implement → lulus + tsc. Commit `feat(web): kartu penugasan PIC dan timeline riwayat tiket`.

### Task 13: Pasang di halaman detail + form tiket baru

**Files:** Modify `apps/client/src/app/portal/tickets/[id]/page.tsx`, `apps/client/src/app/portal/tickets/new/page.tsx`.

- [ ] Detail: kartu Penugasan (staf) + Riwayat; Close hanya bila `can_close`; "Handler" → "PIC"; teks dialog lempar diperbarui; refresh riwayat setelah tutup/lempar/ganti.
- [ ] Form baru: field "Divisi" + "PIC dipilih otomatis setelah tiket dikirim"; tidak mengirim `assigned_to`.
- [ ] vitest + tsc lulus. Commit `feat(web): tampilkan penugasan dan riwayat di detail tiket`.

### Task 14: Verifikasi akhir

- [ ] Full API suite + full vitest + tsc. Self-review diff vs SPEC (tiap baris tabel event, tiap pesan error, tiap anti-goal). Review subagent terpisah atas diff. Perbaikan Critical/Important → commit `fix(...)`.
