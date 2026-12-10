# Revisi pasca-E2E Tahap 3 — Penugasan & SLA · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aturan inti penugasan & SLA sesuai keputusan user: B10, B4, B1, B3, B14, B2, B6.

**Architecture:** Perubahan di service yang sudah ada (`PicPicker`, `TicketCommentController@store`, `BellService`, `PortalMyTicketsController`) + dua perintah terjadwal baru (`tickets:hold-reminder`, `tickets:pm-reminder`) yang hanya menulis lonceng. Satu migrasi menambah kolom `sla_settings.hold_reminder_days`. Data lama tidak diubah.

**Tech Stack:** Laravel 12 PHPUnit (Postgres `kosalla_test_revisi`), Next.js 16 + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-revisi-pasca-e2e-design.md` (Tahap 3)

## Global Constraints

- Aturan hanya berlaku ke depan: penugasan baru, balasan baru, lonceng baru. Tidak ada update massal data lama.
- Pengingat (B3, B6) "sekali": dicek dari lonceng yang sudah ada (kind + ticket_id) setelah titik mulai; dijalankan dua kali tidak dobel.
- Hitungan waktu kerja memakai `SlaTurnService::minutes(a, b, SlaSetting::current())` (mode 24 jam ikut pengaturan).
- Lonceng ditulis lewat `BellService::push` (pelaku/akun nonaktif/dobel per panggilan sudah dibuang di sana).
- Jadwal baru: `->everyTenMinutes()->withoutOverlapping(10)` seperti `tickets:assign-waiting`.
- Test API `bash <scratchpad>/trev.sh test --filter <Nama>` (baseline 713); web `cd apps/client && NODE_OPTIONS=--no-experimental-webstorage npx vitest run <file>` (baseline 500); `npx tsc --noEmit -p .`.
- Migrasi: `2026_12_10_000002_add_hold_reminder_days_to_sla_settings_table` (SPEC menaruh kolom ini di migrasi B12; dimajukan ke sini karena B3 di tahap 3 — tetap 2 migrasi total; migrasi B12 di tahap 4 tidak lagi menambah kolom ini). Setelah membuat migrasi: `trev.sh migrate`.
- Commit identitas git user, tanpa atribusi Claude, tidak di-push.

## Review Focus

- B4: Team Lead **nonaktif** di divisi tiket / Team Lead divisi lain → balasannya tetap dipaksa "Masih kami kerjakan". Test di Task 2.
- B10: divisi yang anggota tersedianya hanya Team Lead → Team Lead tetap terpilih (tiket tidak menggantung). Test di Task 1.
- B1: PIC cuti tetapi tiket tanpa divisi (team_group_id null) → tidak error, TL tidak dicari. Test di Task 3.
- B3/B6: perintah dijalankan dua kali berturut-turut → satu lonceng. Giliran/antrean baru setelah pengingat → boleh pengingat lagi. Test di Task 4 dan 7.
- B2: user disebut, lalu menulis komentar di tiket LAIN → tiket pertama tetap di "Disebut". Test di Task 6.

---

### Task 1: B10 — Team Lead hanya cadangan PIC otomatis

**Files:**
- Modify: `app/Services/Assignment/PicPicker.php` (`compare`, `label`, `note`)
- Test: `tests/Feature/Penugasan/AvailabilityPickTest.php` (tambah) — fixture `PenugasanFixtures` (`division`, `member($team, 'team-lead')`)

**Interfaces:**
- Produces: urutan `candidates()` = tersedia dulu → **non-lead dulu** → beban → terlama tak dapat tiket → id. Label hasil TL tersedia yang kalah karena aturan ini: `'Team Lead (cadangan)'`. Catatan bila pemenang TL: `PicPicker::LEAD_FALLBACK_NOTE = 'Tidak ada anggota lain yang tersedia, Team Lead dipilih sebagai cadangan.'`

- [ ] **Step 1: Test gagal**:
  - `test_member_beats_less_busy_team_lead`: TL 0 tiket aktif, anggota 3 tiket aktif → `pick()` memilih anggota; baris TL `result === 'Team Lead (cadangan)'`.
  - `test_team_lead_is_fallback_when_members_unavailable`: anggota cuti → TL terpilih, `note === PicPicker::LEAD_FALLBACK_NOTE`.
  - `test_division_with_only_a_team_lead_still_gets_a_pic`: satu-satunya anggota TL → TL terpilih.
- [ ] **Step 2: Jalankan** `--filter AvailabilityPickTest` → FAIL (dua pertama).
- [ ] **Step 3: Implementasi** — tambahkan `$a['is_lead']` sebagai kunci kedua di `compare` (false < true); `label`: TL tersedia yang bukan pemenang saat pemenang non-lead → `'Team Lead (cadangan)'`; `note`: pemenang TL dan tidak ada non-lead tersedia → konstanta.
- [ ] **Step 4: Jalankan** `--filter "AvailabilityPick|AssignOnCreate|AssignWaiting|PmDistribution|TransferAssign|Reassign"` → PASS (perbaiki ekspektasi lama yang mengandaikan TL bersaing sama rata hanya bila memang bertentangan dengan B10; catat di ledger).
- [ ] **Step 5: Commit** `"PIC otomatis: Team Lead hanya cadangan (B10)"`

---

### Task 2: B4 — balasan selain PIC/Team Lead = "Masih kami kerjakan"

**Files:**
- Modify: `app/Services/Assignment/TicketAssignmentService.php` (method baru), `app/Http/Controllers/Api/TicketCommentController.php` (~263), `app/Http/Controllers/Api/PortalTicketController.php` (~406–415 flag), `apps/client/src/app/portal/tickets/[id]/page.tsx` (~907–914)
- Test: `tests/Feature/Penugasan/SlaTwoWayTest.php` (tambah)

**Interfaces:**
- Produces: `TicketAssignmentService::replyCountsAsHold(User $user, Ticket $ticket): bool` — true bila tiket ber-PIC, pengirim staf (role 1/2), pengirim ≠ PIC, dan bukan Team Lead **aktif** divisi tiket (`isDivisionLead`). Tiket tanpa PIC → false. Payload detail tiket staf: `reply_counts_as_hold: bool`.

- [ ] **Step 1: Test gagal** (pola balasan di `SlaTwoWayTest`):
  - `test_ceo_reply_is_saved_as_still_working`: CEO balas publik tanpa `sla_hold` → komentar `sla_hold=true`; giliran SLA tiket = `work` (bukan `customer`).
  - `test_pm_and_other_staff_and_superadmin_are_forced_too`: masing-masing → `sla_hold=true`.
  - `test_pic_and_active_team_lead_reply_normally`: PIC tanpa centang → `sla_hold=false`; TL aktif divisi → `false`.
  - `test_inactive_lead_or_lead_of_other_division_is_forced`: TL nonaktif (`team_group_user.is_active=false`) / TL divisi lain → `true`.
  - `test_ticket_without_pic_is_not_forced`: tiket tanpa PIC, staf balas → `false`.
  - `test_internal_note_never_holds`: catatan internal dari CEO → `sla_hold=false` (perilaku lama).
  - `test_detail_exposes_reply_counts_as_hold`: GET detail sebagai CEO → `data.reply_counts_as_hold === true`; sebagai PIC → `false`.
- [ ] **Step 2: Jalankan** `--filter SlaTwoWayTest` → FAIL.
- [ ] **Step 3: Implementasi** — controller: `$slaHold = $isStaffSender && !$isInternal && ((bool) ($validated['sla_hold'] ?? false) || $assignment->replyCountsAsHold($user, $ticket));`. FE: bila `ticket.reply_counts_as_hold`, sembunyikan checkbox dan tampilkan kotak biru: `Anda bukan PIC atau Team Lead tiket ini, jadi balasan Anda dikirim sebagai "Masih kami kerjakan". Giliran tetap di Viriya sampai PIC ({nama PIC}) membalas, jadi customer tidak dianggap terlambat.`
- [ ] **Step 4: Jalankan** `--filter "SlaTwoWay|Ticket"` + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Balasan selain PIC/Team Lead otomatis Masih kami kerjakan (B4)"`

---

### Task 3: B1 — balasan customer saat PIC tidak tersedia juga ke Team Lead

**Files:**
- Modify: `app/Services/Bell/BellService.php` (`fromComment`, cabang customer), `app/Http/Controllers/Api/TicketCommentController.php` (penerima email)
- Test: `tests/Feature/Penugasan/BellTest.php` (tambah)

**Interfaces:**
- Produces: `NotificationRecipientService::leadsWhenPicAway(Ticket $ticket, ?CarbonInterface $at = null): Collection` — Team Lead divisi tiket (`divisionLeads`) bila PIC ada dan tidak tersedia menurut `AvailabilityChecker`, selain itu koleksi kosong; plus `picAwayLabel(Ticket $ticket, ?CarbonInterface $at = null): ?string`. Lonceng kind `customer_reply_away`, judul `Customer membalas · PIC sedang {label}`, pesan `{ref} · {PIC} {label}. Balas atau alihkan tiket ini.`

- [ ] **Step 1: Test gagal**:
  - `test_customer_reply_while_pic_on_leave_rings_and_mails_the_lead`: PIC cuti → TL dapat lonceng `customer_reply_away` + `TicketChatNotification` (Notification::fake); PIC tetap dapat lonceng `customer_reply`.
  - `test_pic_available_does_not_involve_the_lead`: TL tidak dapat lonceng/email.
  - `test_pic_away_on_ticket_without_division_is_safe`: tiket tanpa `team_group_id` → 201, tanpa lonceng TL.
- [ ] **Step 2: Jalankan** `--filter BellTest` → FAIL.
- [ ] **Step 3: Implementasi** — BellService cabang customer: setelah push ke PIC, `leadsWhenPicAway` → push kind `customer_reply_away`. Controller: bila pengirim customer, gabungkan `leadsWhenPicAway($ticket)` (yang punya email) ke `$recipients` sebelum `Notification::send`.
- [ ] **Step 4: Jalankan** `--filter "Bell|TicketNotifications|NotificationDelivery"` → PASS.
- [ ] **Step 5: Commit** `"Balasan customer saat PIC tidak tersedia juga ke Team Lead (B1)"`

---

### Task 4: B3 — pengingat "Masih kami kerjakan" (tidak dinilai)

**Files:**
- Create: `database/migrations/2026_12_10_000002_add_hold_reminder_days_to_sla_settings_table.php`, `app/Services/Sla/HoldReminderService.php`
- Modify: `app/Models/SlaSetting.php` (fillable, cast, default 1), `app/Http/Controllers/Api/PortalSlaController.php` (validasi `hold_reminder_days` integer 1–10 + payload), `routes/console.php` (perintah + jadwal), `apps/client/src/lib/sla.ts` (tipe), `apps/client/src/components/portal/SlaSettingsForm.tsx` (isian)
- Test: `tests/Feature/Penugasan/HoldReminderTest.php` (baru), `apps/client/src/components/portal/SlaSettingsForm.test.tsx`

**Interfaces:**
- Produces: `HoldReminderService::run(CarbonInterface $now): int` (jumlah tiket diingatkan). Ambang menit = `hold_reminder_days × (business_hours ? minutesPerDay() : 1440)`. Tiket = terbuka, giliran berjalan terakhir `side === 'work'` (pakai pesan seperti `SlaReportService` — ekstrak/umumkan helper pesan bila perlu tanpa mengubah perilakunya), `minutes ≥ ambang`, dan belum ada lonceng `hold_reminder` untuk tiket itu dengan `created_at ≥ start` giliran. Penerima: PIC + `divisionLeads(team_group_id, org)`. Judul: `Belum ada kabar ke customer sejak kemarin` (1 hari) / `Belum ada kabar ke customer sejak {n} hari kerja`; pesan `{ref} · balasan terakhir "Masih kami kerjakan". Kirim pembaruan ke customer.` Perintah `tickets:hold-reminder`.

- [ ] **Step 1: Test gagal** (`Carbon::setTestNow` UTC):
  - `test_reminds_pic_and_lead_after_one_work_day_once`: balasan hold Selasa 09.00 WIB, now Rabu 09.30 WIB → 1 lonceng ke PIC + TL; run lagi → tetap 1.
  - `test_not_before_threshold`: now Selasa 16.00 WIB → 0.
  - `test_new_work_turn_can_remind_again`: setelah pengingat, staf balas biasa → customer balas → staf hold lagi → ≥ ambang → lonceng ke-2.
  - `test_setting_two_days`: `hold_reminder_days=2` → 1 hari belum, 2 hari ya.
  - `test_does_not_change_sla_status`: giliran `work` tetap `not_scored` setelah pengingat.
  - `test_settings_api_validates_and_returns_hold_reminder_days`: PUT 0 → 422; PUT 3 → 200, GET → 3.
  - `test_scheduled_every_ten_minutes`.
  - FE: `SlaSettingsForm` mengirim `hold_reminder_days` yang diubah (label `Pengingat bila belum ada kabar ke customer setelah`, `aria-label="Hari pengingat"`).
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** migrasi (`unsignedTinyInteger('hold_reminder_days')->default(1)`), `trev.sh migrate`, model, controller, service, perintah, FE.
- [ ] **Step 4: Jalankan** `--filter "HoldReminder|SlaTwoWay|SlaSettings"` + test FE + `tsc` → PASS.
- [ ] **Step 5: Commit** `"Pengingat Masih kami kerjakan ke PIC dan Team Lead (B3)"`

---

### Task 5: B14 — kartu "Menunggu balasan Anda > 1 hari"

**Files:**
- Modify: `apps/client/src/lib/my-tickets.ts` (`myTicketStats`), `apps/client/src/app/portal/my-tickets/page.tsx` (label kartu)
- Test: `apps/client/src/lib/my-tickets.test.ts`

- [ ] **Step 1: Test gagal** — 3 tiket dipegang menunggu 2 hari: `last_public_from` `customer`, `null`, `viriya` → `waitingOverDay === 2`; customer 2 jam → tidak dihitung.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** filter `last_public_from !== "viriya"`; label kartu `Menunggu balasan Anda > 1 hari`.
- [ ] **Step 4: Jalankan** → PASS.
- [ ] **Step 5: Commit** `"Kartu menunggu balasan hanya giliran Viriya (B14)"`

---

### Task 6: B2 — tiket hilang dari "Disebut" setelah menanggapi

**Files:**
- Modify: `app/Http/Controllers/Api/PortalMyTicketsController.php` (`index`), `apps/client/src/app/portal/my-tickets/page.tsx` (keterangan tab)
- Test: `tests/Feature/Penugasan/MyTicketsTest.php` (tambah)

- [ ] **Step 1: Test gagal**:
  - `test_mention_disappears_after_i_respond`: disebut di tiket A, lalu user menulis catatan internal di A → A tidak ada di `mentioned`.
  - `test_public_reply_also_counts`: balasan publik → hilang.
  - `test_mentioned_again_shows_again`: setelah menanggapi, disebut lagi → muncul.
  - `test_reply_in_another_ticket_does_not_count`: menanggapi di tiket B → A tetap ada.
- [ ] **Step 2: Jalankan** `--filter MyTicketsTest` → FAIL.
- [ ] **Step 3: Implementasi** — ambil komentar terakhir user per tiket (`ticket_comments.user_id = user`, `max(created_at)` per ticket_id untuk tiket di `$latestMention`); buang tiket yang komentar terakhirnya ≥ waktu sebutan terbaru. FE: keterangan kecil `Tiket di "Disebut" hilang sendiri setelah Anda menanggapi.` di sebelah tab.
- [ ] **Step 4: Jalankan** `--filter "MyTickets|Mention"` → PASS.
- [ ] **Step 5: Commit** `"Tiket hilang dari Disebut setelah ditanggapi (B2)"`

---

### Task 7: B6 — pengingat PM + kartu "Menunggu distribusi"

**Files:**
- Create: `app/Services/Assignment/PmReminderService.php`
- Modify: `app/Http/Controllers/Api/PortalMyTicketsController.php` (`awaiting_distribution`), `routes/console.php`, `apps/client/src/lib/my-tickets.ts`, `apps/client/src/app/portal/my-tickets/page.tsx`, `apps/client/src/components/portal/NotificationBell.tsx` (klik `pm_reminder`/`pm_queued` → `/portal/distribution`)
- Test: `tests/Feature/Penugasan/PmReminderTest.php` (baru), `MyTicketsTest.php` (tambah), `apps/client/src/lib/my-tickets.test.ts`, `NotificationBell.test.tsx`

**Interfaces:**
- Produces:
  - API `portal/my-tickets` + `awaiting_distribution: {count:int, oldest: {id, ticket_number, subject, priority, waiting_since} | null} | null` (null bila user bukan PM proyek mana pun).
  - `PmReminderService::run(CarbonInterface $now): int`, `PmReminderService::WAIT_MINUTES = 120`. Titik mulai = event `pm_queued` terakhir tiket (fallback `created_at`); "sekali" = belum ada lonceng `pm_reminder` tiket itu ke PM itu setelah titik mulai. Judul `Tiket proyek menunggu distribusi 2 jam`, pesan `{ref} · {proyek} · prioritas {label}`. Perintah `tickets:pm-reminder`.
  - FE `MyTicketLists.awaitingDistribution`, kartu `Menunggu distribusi` (tone amber) menggantikan kartu pertama bila user PM; baris kuning `{n} tiket proyek menunggu Anda distribusikan` + tombol `Buka Distribusi Tiket`.

- [ ] **Step 1: Test gagal**:
  - API: PM dengan 2 tiket antrean → `awaiting_distribution.count === 2`, `oldest.id` = tertua; staf bukan PM → `null`.
  - Service: antrean 3 jam kerja → 1 lonceng ke PM; run lagi → tetap 1; antrean 1 jam → 0; PM diganti (event `pm_queued` baru) → boleh lagi.
  - `test_scheduled_every_ten_minutes`.
  - FE: `getMyTickets` memetakan `awaiting_distribution`; NotificationBell klik item `pm_reminder` → `push("/portal/distribution")`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi**.
- [ ] **Step 4: Jalankan** `--filter "PmReminder|MyTickets|PmDistribution|Bell"` + test FE + `tsc` → PASS; lalu suite penuh API + web.
- [ ] **Step 5: Commit** `"Pengingat PM dan kartu Menunggu distribusi (B6)"`

---

## Selesai tahap 3
- Suite API + web hijau, tsc bersih, eslint bersih untuk file baru.
- Ledger + memori; catatan deploy: jadwal baru `tickets:hold-reminder`, `tickets:pm-reminder`; migrasi `hold_reminder_days`.
- Lanjut PLAN tahap 4.
