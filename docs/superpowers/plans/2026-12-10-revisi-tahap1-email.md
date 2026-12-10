# Revisi pasca-E2E Tahap 1 — Email desain baru · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiga email polos memakai desain B (T16), email balasan memuat artikel KB (F1), CEO menerima ringkasan harian (B8b).

**Architecture:** View Blade memakai komponen `x-email.*` yang sudah ada (pola `ticket-transferred`). Ringkasan CEO = service baca-saja `CeoDigestService` + notifikasi + perintah artisan terjadwal; tidak ada tabel baru.

**Tech Stack:** Laravel 12, PHP 8.4, PHPUnit (Postgres Docker `kosalla-test-pg`, db `kosalla_test_revisi`).

**Spec:** `docs/superpowers/specs/2026-12-10-revisi-pasca-e2e-design.md` (Tahap 1)

## Global Constraints

- Bahasa Indonesia untuk semua teks email; waktu ditampilkan WIB via `EmailFormat::dateTime`.
- Subjek email TIDAK diubah (dipakai test & filter kotak masuk).
- Isi HTML pengguna selalu lewat `HtmlSanitizer::cleanForEmail()`; nilai lain di-escape (`{{ }}`).
- CEO tidak bisa membuka halaman Admin → email kontrak untuk CEO tanpa tombol (perilaku sekarang).
- Commit pakai identitas git user, tanpa atribusi Claude. Tidak di-push.
- Test API: `bash <scratchpad>/trev.sh test --filter <Nama>`; seluruh suite: `bash <scratchpad>/trev.sh test` (baseline 685 hijau).

## Review Focus

- Tiket tanpa divisi / tanpa PIC / tanpa deskripsi → email penugasan tetap render tanpa baris kosong (komponen `x-email.data` membuang nilai null). Test di Task 1.
- Isi catatan internal berisi HTML berbahaya (`<script>`) → tidak lolos ke email mention. Test di Task 2.
- Kontrak sudah habis (days_left negatif) → pil merah "sudah habis N hari", bukan angka negatif. Test di Task 3.
- Artikel yang dilampirkan lalu di-unpublish/dihapus setelah balasan → email tetap terkirim (relasi kosong = kotak tidak muncul). Test di Task 4.
- Hari libur / akhir pekan dan CEO tanpa email → ringkasan tidak dikirim / penerima dilewati. Test di Task 5.

---

### Task 1: Email "Tiket ditugaskan ke Anda" / "PIC dialihkan" desain B

**Files:**
- Modify: `resources/views/emails/ticket-assigned.blade.php` (ganti seluruhnya)
- Modify: `app/Notifications/TicketAssignedNotification.php` (data view)
- Test: `tests/Feature/Notification/TicketAssignedMailTest.php` (baru)

**Interfaces:**
- Produces: view menerima `ticket, subjectLine, frontendUrl, audience, byUserName, reason, newPicName, preheader, reasonLine` (nama `reason` sudah dipakai untuk alasan ganti PIC, jadi kalimat kaki = `reasonLine`).

- [ ] **Step 1: Tulis test gagal** — `TicketAssignedMailTest` (pola setup `TicketCreatedMailTest`: org "CV Mitra Agro", divisi `TeamGroup` "Tim Database", creator custstaff "Hendra Gunawan", tiket priority `high`, description `<p>Query lambat.</p>`):
  - `test_new_audience_uses_design_b`: render untuk audience `new`, byUserName null →
    contains `KOSALLA`, `Tiket ditugaskan ke Anda`, `CV Mitra Agro</b> sekarang Anda pegang sebagai PIC.`, `Dipilih otomatis oleh sistem.`, `Detail masalah`, `<p>Query lambat.</p>`, `Tinggi`, `Tim Database`, `Hendra Gunawan`, `Buka tiket`, `https://kosalla.test/portal/tickets/{id}`, `karena ditugaskan sebagai PIC tiket ini`.
  - `test_new_audience_with_actor_and_reason`: byUserName "Dina DBA", reason "Didistribusikan PM" → contains `Diatur oleh <b>Dina DBA</b>`, kotak `Alasan` berisi `Didistribusikan PM`.
  - `test_old_audience`: audience `old`, newPicName "Andi" → contains `PIC dialihkan`, `tidak lagi Anda pegang. PIC sekarang: <b>Andi</b>`, `karena sebelumnya Anda PIC tiket ini`; not contains `sekarang Anda pegang`.
  - `test_missing_division_and_description_render`: tiket tanpa team_group_id & description null → render OK, not contains `Divisi`, not contains `Detail masalah`.
  - `test_subject_unchanged`: subject tetap `[Kosalla] {nomor} | DITUGASKAN KE ANDA | subject : {subjek}`.

- [ ] **Step 2: Jalankan** `trev.sh test --filter TicketAssignedMailTest` → FAIL (teks desain B belum ada).

- [ ] **Step 3: Implementasi.** Notifikasi: `loadMissing(['creator:id,name,email','organization:id,name','teamGroup:id,name'])`; `frontendUrl` = `EmailFormat::ticketUrl($t)`; `preheader` = new: "Tiket {nomor} sekarang Anda pegang." / old: "Tiket {nomor} dialihkan ke {newPicName}."; `reasonLine` sesuai SPEC. View: `x-email.layout` ribbon "Tiket ditugaskan ke Anda" (new) / "PIC dialihkan" (old), title = subjek; lead per SPEC + kalimat "Diatur oleh <b>…</b>." atau "Dipilih otomatis oleh sistem."; `x-email.message name="Detail masalah"` hanya bila `description_html` tidak kosong; `x-email.message name="Alasan" :initials-of="$byUserName ?? 'Sistem'"` hanya bila `reason`; `x-email.data` rows: Nomor tiket (mono), Status (pill), Prioritas (`EmailFormat::priorityLabel`), Divisi (`teamGroup?->name`), Pelapor; `x-email.button label="Buka tiket"`.

- [ ] **Step 4: Jalankan** test Task 1 + `--filter "ChangePic|PmDistribution|AssignWaiting|Reassign"` → PASS.

- [ ] **Step 5: Commit** `git commit -m "Email penugasan PIC pakai desain baru (T16)"`

---

### Task 2: Email "Anda disebut" desain B

**Files:**
- Modify: `resources/views/emails/ticket-mention.blade.php`, `app/Notifications/TicketMentionNotification.php`
- Test: `tests/Feature/Notification/TicketMentionMailTest.php` (baru)

**Interfaces:**
- Produces: view menerima `ticket, comment, subjectLine, byUserName, frontendUrl, preheader, reason`. `excerpt` dihapus (diganti isi utuh).

- [ ] **Step 1: Tulis test gagal**:
  - `test_mention_uses_internal_design_b`: catatan `<p>@Bambang tolong setujui restart.</p>`, penyebut "Dina DBA", tiket ber-PIC "Dina DBA" → contains `Catatan internal`, `hanya untuk staf Viriya`, `Dina DBA</b> menyebut Anda di catatan internal tiket <b>CV Mitra Agro</b>`, `tolong setujui restart`, `catatan internal ·` (meta kotak), `PIC`, `Buka tiket`, `karena disebut (@) di tiket ini`.
  - `test_script_in_note_is_stripped`: body `<p>ok</p><script>alert(1)</script>` → not contains `<script>`.
  - `test_subject_unchanged`: `[Kosalla] {nomor} | Dina DBA menyebut Anda di catatan internal`.

- [ ] **Step 2: Jalankan** `--filter TicketMentionMailTest` → FAIL.

- [ ] **Step 3: Implementasi.** `x-email.layout :internal="true"`, title subjek, lead per SPEC, `x-email.message :internal="true" :name="$byUserName" :meta="'catatan internal · ' . EmailFormat::dateTime($comment->created_at)"` berisi `HtmlSanitizer::cleanForEmail($comment->body)`; data: Status (pill), PIC (`assignee?->name`); tombol "Buka tiket"; preheader = `EmailFormat::snippet($comment->body)`.

- [ ] **Step 4: Jalankan** Task 2 + `--filter MentionTest` → PASS.

- [ ] **Step 5: Commit** `"Email mention pakai desain baru (T16)"`

---

### Task 3: Email pengingat kontrak desain B

**Files:**
- Modify: `resources/views/emails/contract-reminder.blade.php`, `app/Notifications/ContractReminderNotification.php`
- Test: `tests/Feature/Admin/ContractReminderCeoTest.php` (tambah test), `tests/Feature/Notification/ContractReminderMailTest.php` (baru)

**Interfaces:**
- Consumes: `ContractAttentionService::rows()` (kunci `organization.name, contract_number, end_date, days_left, followup_label, followup_note`) dan `counts()` (`expired, soon, reminder, total`).

- [ ] **Step 1: Tulis test gagal** (`ContractReminderMailTest`, bangun `rows` array langsung tanpa DB kontrak):
  - `test_design_b_table`: 2 baris (days_left 3 dan 17) → contains `Pengingat kontrak`, `2 kontrak perlu ditindaklanjuti`, nomor kontrak dalam `font-family:Consolas`, `3 hari lagi`, `17 hari lagi`, warna pil `#be123c` (≤7 hari) dan `#92580a` (≤30).
  - `test_expired_row`: days_left -4 → contains `sudah habis 4 hari`, not contains `-4`.
  - `test_admin_gets_button_ceo_does_not`: admin html contains `Buka halaman Contracts` + `/admin/contracts`; ceo html not contains `/admin/contracts` dan contains `Tindak lanjut dicatat oleh Admin Viriya`.
  - `test_footer_reason`: contains `terdaftar sebagai Admin atau CEO Kosalla`, `jangan dibalas`.
  Test lama `ContractReminderCeoTest` harus tetap hijau tanpa diubah.

- [ ] **Step 2: Jalankan** `--filter ContractReminder` → FAIL test baru.

- [ ] **Step 3: Implementasi.** `x-email.layout :no-ticket="true"` ribbon "Pengingat kontrak", title `{total} kontrak perlu ditindaklanjuti`, lead: "Sudah habis: <b>{expired}</b> · 30 hari lagi atau kurang: <b>{soon}</b> · Masuk masa pengingat: <b>{reminder}</b>. Segera hubungi customer untuk perpanjangan." Tabel inline-style (pola `x-email.data`, `role="presentation"`, kolom Organisasi / Nomor / Berakhir (`EmailFormat::date`) / Sisa (pil) / Tindak lanjut). Pil: days_left < 0 → merah "sudah habis N hari"; ≤7 → merah "N hari lagi"; ≤30 → kuning (`#fdf3dc`/`#92580a`); lainnya abu. Superadmin: `x-email.button label="Buka halaman Contracts"`; CEO: `x-email.text` "Tindak lanjut dicatat oleh Admin Viriya di halaman Contracts." `preheader` = lead tanpa HTML; `reason` per SPEC.

- [ ] **Step 4: Jalankan** `--filter "ContractReminder|ContractAttention"` → PASS.

- [ ] **Step 5: Commit** `"Email pengingat kontrak pakai desain baru (T16)"`

---

### Task 4: Artikel KB di email balasan (F1)

**Files:**
- Modify: `app/Notifications/TicketChatNotification.php`, `resources/views/emails/ticket-chat.blade.php`
- Create: `resources/views/components/email/articles.blade.php`
- Test: `tests/Feature/Notification/TicketChatMailTest.php` (tambah test)

**Interfaces:**
- Produces: komponen `<x-email.articles :articles="[['title'=>…,'product'=>?string,'url'=>…], …]" />` (tidak merender apa pun bila kosong).

- [ ] **Step 1: Tulis test gagal** di `TicketChatMailTest`:
  - `test_public_reply_lists_attached_articles`: buat 2 `KbArticle` (status published, slug `bangun-ulang-indeks`, `cek-laporan`), sisipkan ke `ticket_comment_articles` untuk komentar publik staf; render untuk customer → contains `Artikel yang dilampirkan`, kedua judul, `https://kosalla.test/portal/tutorial/bangun-ulang-indeks` (tanpa `org_id`).
  - `test_staff_recipient_link_has_org_id`: render untuk viriyastaff → URL berakhiran `?org_id={org}`.
  - `test_no_articles_no_box`: balasan tanpa artikel → not contains `Artikel yang dilampirkan`.
  - `test_deleted_article_skipped`: artikel dilampirkan lalu dihapus → render OK, kotak tidak muncul.

- [ ] **Step 2: Jalankan** `--filter TicketChatMailTest` → FAIL.

- [ ] **Step 3: Implementasi.** Notifikasi: bila komentar bukan internal → `loadMissing('articles.product:id,name')`, petakan ke array `title/product/url`; url = `rtrim(frontend_url,'/') . "/portal/tutorial/{slug}"` + `"?org_id={$ticket->organization_id}"` bila `$notifiable->master_role_id` ∈ [1,2]. Komponen: kotak `#f0fdfa` border `#99f6e4`, label "ARTIKEL YANG DILAMPIRKAN", per artikel judul bertautan + "Knowledge Base · {produk}". View chat: sisipkan `<x-email.articles>` setelah `x-email.message`.

- [ ] **Step 4: Jalankan** `--filter "TicketChat|KbInsert|SisipkanArtikel"` → PASS.

- [ ] **Step 5: Commit** `"Email balasan memuat artikel KB yang disisipkan (F1)"`

---

### Task 5: Ringkasan harian CEO (B8b)

**Files:**
- Create: `app/Services/CeoDigestService.php`, `app/Notifications/CeoDailyDigestNotification.php`, `resources/views/emails/ceo-digest.blade.php`
- Modify: `routes/console.php` (perintah `tickets:ceo-digest` + jadwal)
- Test: `tests/Feature/Notification/CeoDigestTest.php` (baru)

**Interfaces:**
- Consumes: `SlaSetting::current()`, `workDays()`, `holidayDates()`, `SlaTurnService::minutes()`, `SlaReportService::overdue()`, `NotificationRecipientService::ceos()`, `AvailabilityChecker::unavailable()`, `PicPicker::CLOSED_STATUSES`.
- Produces:
  - `CeoDigestService::isWorkDay(CarbonInterface $at): bool` — hari (WIB) ada di `workDays()` dan tanggalnya tidak di `holidayDates()` (berlaku juga mode 24 jam).
  - `CeoDigestService::build(CarbonInterface $now): array{counts: array{new:int, closed:int, open:int, late:int}, attention: list<array{ticket_id:int, ticket_number:string, subject:string, line:string, tag:string, tone:'late'|'queue'|'away'}>}`
  - `CeoDigestService::PM_WAIT_MINUTES = 120`, `CeoDigestService::MAX_ROWS = 10`.

- [ ] **Step 1: Tulis test gagal** (`Carbon::setTestNow` dalam UTC; Kamis 2026-12-10 10:00 UTC = 17.00 WIB):
  - `test_counts`: 2 tiket dibuat hari itu (WIB), 1 ditutup hari itu (`closed_at`), 1 tiket kemarin masih terbuka → `counts` = `new 2, closed 1, open 2, late` = jumlah `overdue()`.
  - `test_attention_order_and_dedup`: tiket A lewat target + PIC cuti → muncul sekali dengan tone `late`; tiket B antrean PM 3 jam kerja (event `pm_queued`) → tone `queue`, tag `Belum ada PIC`; tiket C PIC cuti (`UserUnavailability` aktif) → tone `away`, tag = label cuti; urutan late → queue → away.
  - `test_queue_under_two_work_hours_not_listed`: antrean 1 jam → tidak muncul.
  - `test_max_ten_rows`: 12 tiket lewat target → 10 baris.
  - `test_command_sends_to_ceo_only_on_workday`: CEO (is_ceo, email), CEO tanpa email, superadmin, staf biasa; `Notification::fake()`; `artisan tickets:ceo-digest` pada Kamis → `assertSentTo` CEO ber-email saja, `assertNothingSentTo` lainnya.
  - `test_command_skips_weekend_and_holiday`: Sabtu → `assertNothingSent()`; Kamis yang ada di `holidays` → `assertNothingSent()`.
  - `test_mail_content`: render untuk CEO → contains `Ringkasan harian`, `Tiket hari ini · Kamis, 10 Des 2026`, `Tiket baru`, `Selesai`, `Masih terbuka`, `Lewat target`, `Perlu perhatian`, `Buka Dashboard`, `https://kosalla.test/portal`, `karena Anda CEO di Kosalla`; dengan attention kosong → contains `Tidak ada tiket yang perlu perhatian.`
  - `test_scheduled_daily_1700_wib`: `Schedule` berisi perintah `tickets:ceo-digest` dengan ekspresi `0 17 * * *` dan timezone `Asia/Jakarta`.

- [ ] **Step 2: Jalankan** `--filter CeoDigestTest` → FAIL (kelas belum ada).

- [ ] **Step 3: Implementasi service.** Batas hari = `now->timezone('Asia/Jakarta')->startOfDay()` s.d. `endOfDay()` (ke UTC untuk query). open = tiket `status` ∉ CLOSED_STATUSES dan `closed_at` null. late & baris `late` dari `overdue()` (line: "{org} · menunggu {Viriya|customer} {EmailFormat::duration}", tag "Lewat target"). Antrean: tiket proyek ber-PM aktif tanpa divisi & PIC (query sama `PortalDistributionController::index`), waktu tunggu = `SlaTurnService::minutes(event pm_queued terakhir, now, set)` ≥ 120 → line "{proyek} · menunggu distribusi PM {durasi}", tag "Belum ada PIC". Away: tiket terbuka ber-PIC yang PIC-nya ada di `unavailable()` → line "{org} · PIC {nama}", tag = label. Gabung, buang duplikat ticket_id (yang pertama menang), potong `MAX_ROWS`.

- [ ] **Step 4: Implementasi notifikasi + view + perintah.** Notifikasi `via mail`, subjek `[Kosalla] Ringkasan tiket {tanggal}` (`j M Y`, WIB), view desain B `no-ticket`, ribbon "Ringkasan harian", title `Tiket hari ini · {hari, tanggal}` (`l, j M Y` locale id), lead "Gambaran satu hari dari semua organisasi. Email per tiket tetap Anda terima seperti biasa.", empat kotak angka (late merah), daftar "Perlu perhatian" atau `Tidak ada tiket yang perlu perhatian.`, tombol "Buka Dashboard" → `{frontend_url}/portal`, reason "Anda menerima email ini karena Anda CEO di Kosalla. Tidak dikirim di hari libur." Perintah di `routes/console.php`: lewati bila `!isWorkDay(now())` (info "Bukan hari kerja."), penerima `ceos()->whereNotNull('email')`; jadwal `->dailyAt('17:00')->timezone('Asia/Jakarta')`.

- [ ] **Step 5: Jalankan** `--filter CeoDigestTest` → PASS, lalu seluruh suite `trev.sh test` → hijau (685 + test baru).

- [ ] **Step 6: Commit** `"Ringkasan harian tiket untuk CEO (B8b)"`

---

## Selesai tahap 1
- Suite API hijau, `php -l` bersih untuk file baru.
- Ledger `.superpowers/sdd/progress.md`: tandai Tahap 1 selesai + commit.
- Lanjut tulis PLAN Tahap 2.
