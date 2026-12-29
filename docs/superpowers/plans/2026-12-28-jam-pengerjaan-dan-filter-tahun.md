# Jam Pengerjaan Tiket dan Filter Tahun — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staf Viriya bisa mengisi jam pengerjaan pada tiket selama masih terbuka; setelah ditutup, tiket itu dinilai SLA-nya dari jam tersebut sebagai waktu Viriya, dan daftar tiket staf bisa disaring per tahun.

**Architecture:** Lima kolom `work_*` di `tickets` + dua jenis `TicketEvent`. Satu layanan (`TicketWorkHoursService`) memegang aturan siapa-boleh dan simpan/hapus. Dua hitungan SLA yang sudah ada (`SlaReportService`, `TicketSlaService`) membaca `work_minutes` di satu titik masing-masing. Filter tahun adalah satu parameter `year` di `PortalTicketController::index`.

**Tech Stack:** Laravel 12 / PHP 8.4 / PostgreSQL (PHPUnit), Next.js 16 / React 19 / Tailwind v4 (Vitest + Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-28-jam-pengerjaan-dan-filter-tahun-design.md`

## Global Constraints

- Branch `feat/jam-pengerjaan`, lokal saja. Tidak ada `git push`. Commit memakai identitas git user, tanpa atribusi AI apa pun.
- TDD: tes ditulis dan dilihat gagal dulu. Satu commit per task setelah tesnya hijau.
- Semua teks layar dan pesan API berbahasa Indonesia, kalimat biasa.
- Customer tidak boleh menerima `work_minutes`, `work_date`, `work_note`, `work_by`, `work_at`, `work`, `can_set_work_hours` di jawaban API mana pun.
- Batas: 1 ≤ `minutes` ≤ 59.999 (999 jam 59 menit); `note` ≤ 500 huruf; `work_date` ≤ hari ini (WIB).
- Jam pengerjaan hanya bisa diisi, diubah, dan dihapus selama tiket TERBUKA dan bukan internal (`is_internal` false). Setelah ditutup (`TicketAssignmentService::isClosed`) terkunci untuk semua orang, dan baru saat itulah jam memengaruhi SLA.
- Tidak mengubah: PDF, `TicketStatsService`, kotak "Avg. Response", cara menutup tiket, layar customer.
- Tes API: `env DB_HOST=127.0.0.1 DB_PORT=54330 DB_USERNAME=postgres DB_PASSWORD=$PW DB_DATABASE=kosalla_test_gab_ai php artisan test <berkas>` dari `kosalla-api` (`PW=$(docker exec kosalla-pgvector printenv POSTGRES_PASSWORD)`). Tes web: `NODE_OPTIONS=--no-experimental-webstorage pnpm exec vitest run <berkas>` dari `apps/client`.
- `Carbon::setTestNow` di tes harus UTC. Fixture: trait `Tests\Feature\Penugasan\PenugasanFixtures` (`orgWithContract`, `division`, `member`, `customer`).

## Review Focus

1. Customer memanggil `GET /api/portal/tickets` dan detail tiket ber-jam manual → tidak ada kunci `work*` (Task 2).
2. Jam diisi tepat sama dengan target (mis. 240 menit, target 4 jam) → "Tepat waktu"; 241 → "Lewat target" (Task 3).
3. Tiket terbuka yang sudah berjam pengerjaan → SLA berjalan, daftar lewat target, dan pengingat tidak berubah sampai tiket ditutup (Task 3).
4. Tiket dibuat 31 Des 2026 23.30 WIB (= 16.30 UTC) masuk tahun 2026; 1 Jan 2027 00.10 WIB (= 31 Des 17.10 UTC) masuk 2027 (Task 5).
5. Menyimpan nilai yang sama dua kali → tidak ada baris riwayat kedua (Task 1).

---

### Task 1: Simpan, ubah, hapus jam pengerjaan + riwayat (API)

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_28_000001_add_work_hours_to_tickets.php`
- Create: `kosalla-api/app/Services/TicketWorkHoursService.php`
- Create: `kosalla-api/app/Http/Controllers/Api/TicketWorkHoursController.php`
- Modify: `kosalla-api/app/Models/Ticket.php` (fillable, casts: `work_minutes` integer, `work_date` date, `work_at` datetime; relasi `workBy()`)
- Modify: `kosalla-api/app/Models/TicketEvent.php` (konstanta `WORK_HOURS_SET = 'work_hours_set'`, `WORK_HOURS_CLEARED = 'work_hours_cleared'`)
- Modify: `kosalla-api/app/Services/TicketHistoryService.php` (judul + rincian staf; jenis baru TIDAK ditambahkan ke daftar customer di baris 27–33)
- Modify: `kosalla-api/routes/api.php` (di grup yang memuat `tickets/{ticket}/close`, baris ±365)
- Test: `kosalla-api/tests/Feature/Ticket/WorkHoursTest.php`

**Interfaces:**
- Produces:
  - `TicketWorkHoursService::MAX_MINUTES = 59999`
  - `canSet(User $user, Ticket $ticket): bool` — `closeRole` tidak null, tiket masih terbuka, bukan internal.
  - `blockedReason(User $user, Ticket $ticket): ?array{status:int,message:string}` — 403 "Hanya PIC, Team Lead divisi, atau admin yang bisa mengisi jam pengerjaan."; 422 "Jam pengerjaan hanya bisa diisi sebelum tiket ditutup."; 422 "Tiket internal tidak memakai jam pengerjaan." Dipakai `PUT` dan `DELETE`.
  - `set(Ticket $ticket, User $actor, int $minutes, ?string $workDate, ?string $note): Ticket`
  - `clear(Ticket $ticket, User $actor): Ticket`
  - `payload(Ticket $ticket): ?array{minutes:int,date:?string,note:?string,by_name:?string,at:?string}`
  - `static label(int $minutes): string` — "30 menit", "1 jam", "3 jam 30 menit".
  - `PUT /api/tickets/{ticket}/work-hours` body `{minutes, work_date?, note?}` → `{ok:true, message:"Jam pengerjaan disimpan.", data:{work:{…}}}`
  - `DELETE /api/tickets/{ticket}/work-hours` → `{ok:true, message:"Jam pengerjaan dihapus.", data:{work:null}}`

- [ ] **Step 1: Tulis tes yang gagal** di `WorkHoursTest` (extends `ApiTestCase`, `use PenugasanFixtures`). Penyiapan: org + divisi + PIC `andi` + anggota lain `dina` + Team Lead (`member($team, 'team-lead')`, sesuaikan nama peran dengan `CloseTicketTest`) + superadmin + customer; tiket TERBUKA (`status open`, `assigned_to` andi, `team_group_id` divisi).

```php
public function test_pic_mengisi_jam_pengerjaan_dan_tercatat_di_riwayat(): void
// PUT minutes=210, work_date='2026-12-26', note='Perbaikan routing lewat remote.' → 200
// assertDatabaseHas tickets: work_minutes 210, work_by andi->id; work_at tidak null
// json('data.work') === ['minutes'=>210,'date'=>'2026-12-26','note'=>'Perbaikan routing lewat remote.','by_name'=>$andi->name,'at'=>…]
// TicketEvent type work_hours_set, actor andi, meta = ['minutes'=>210,'previous_minutes'=>null,'work_date'=>'2026-12-26']
// GET /api/portal/tickets/{id}/history (staf) memuat judul "Jam pengerjaan diisi: 3 jam 30 menit oleh {$andi->name}"

public function test_team_lead_dan_superadmin_boleh_staf_lain_ceo_dan_customer_tidak(): void
// lead 200, superadmin 200; dina 403; CEO (is_ceo true, bukan PIC) 403; customer 403

public function test_tiket_tertutup_terkunci_dan_tiket_internal_ditolak_422(): void
// tiket closed: PUT → 422 "Jam pengerjaan hanya bisa diisi sebelum tiket ditutup." untuk PIC, Team Lead, DAN superadmin
// tiket open berjam 210 lalu ditutup: PUT 240 → 422, DELETE → 422, work_minutes tetap 210, tanpa event baru
// tiket is_internal (open) → 422

public function test_batas_isian(): void
// minutes 0 → 422; 59999 → 200; 60000 → 422; note 501 huruf → 422; work_date besok → 422; work_date hari ini → 200

public function test_mengubah_mencatat_nilai_lama_dan_nilai_sama_tidak_mencatat_ulang(): void
// 210 lalu 240 → event kedua meta.previous_minutes 210, judul "Jam pengerjaan diubah: 3 jam 30 menit → 4 jam oleh …"
// kirim 240 lagi dengan tanggal+catatan sama → jumlah event work_hours_set tetap 2

public function test_menghapus_mengosongkan_kolom_dan_tercatat(): void
// DELETE → 200, lima kolom null, event work_hours_cleared meta.previous_minutes 240,
// judul "Jam pengerjaan dihapus oleh …"; DELETE saat kosong → 200 tanpa event baru

public function test_riwayat_customer_tidak_memuat_jam_pengerjaan(): void
// GET history sebagai customer: tidak ada judul yang mengandung "Jam pengerjaan"
```

- [ ] **Step 2: Jalankan, pastikan gagal** (rute belum ada → 404/405).
- [ ] **Step 3: Migrasi** — `work_minutes` unsignedInteger nullable; `work_date` date nullable; `work_note` string(500) nullable; `work_by` foreignId nullable → `users`, `nullOnDelete`; `work_at` timestamp nullable. `down()` membuang kelimanya. Jalankan juga di DB dev lokal (`kosalla_gabungan_ai`) dan buat ulang templat tes bila tes memakainya.
- [ ] **Step 4: Layanan, controller, rute, model, riwayat.** `set`/`clear` di dalam `DB::transaction`, memakai `TicketEvent::record`. Validasi controller: `minutes` integer 1..59999, `work_date` `date_format:Y-m-d` + `before_or_equal` hari ini WIB, `note` string max 500 (string kosong → null). Rincian riwayat staf untuk `work_hours_set`: gabungan `Dikerjakan {tgl}` dan catatan, dipisah " · ".
- [ ] **Step 5: Jalankan tes sampai lulus**, lalu `tests/Feature/Penugasan/TicketHistoryEndpointTest.php` dan `CloseTicketTest.php` (tidak boleh rusak).
- [ ] **Step 6: Commit** `feat(api): jam pengerjaan tiket (isi, ubah, hapus) + riwayat`

### Task 2: Detail tiket untuk staf, dan tertutup rapat untuk customer (API)

**Files:**
- Modify: `kosalla-api/app/Models/Ticket.php` (`$hidden` memuat lima kolom `work_*`)
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php` (`show`, dekat `can_close` baris ±426–433)
- Test: `kosalla-api/tests/Feature/Ticket/WorkHoursVisibilityTest.php`

**Interfaces:**
- Consumes: `TicketWorkHoursService::payload`, `canSet`.
- Produces: detail tiket staf memuat `work` (null atau objek) dan `can_set_work_hours` (bool). Kolom mentah `work_*` tidak pernah diserialisasi untuk siapa pun.

- [ ] **Step 1: Tes gagal**

```php
public function test_staf_melihat_work_dan_can_set_work_hours(): void
// tiket terbuka: PIC can_set_work_hours true dan work.minutes 210 setelah diisi; staf lain yang boleh melihat: work terisi, can_set false
// tiket yang sama setelah ditutup: work.minutes 210, can_set_work_hours false untuk PIC dan superadmin

public function test_customer_tidak_menerima_apa_pun_tentang_jam_pengerjaan(): void
// customer: GET /api/portal/tickets, GET /api/portal/tickets/{id}, GET beranda customer (rute PortalHomeController)
// untuk tiap jawaban: json_encode(isi) tidak mengandung 'work_minutes','work_note','work_date','work_by','work_at','"work"','can_set_work_hours'
// dan tidak mengandung teks catatan ('Perbaikan routing lewat remote.')

public function test_jawaban_tutup_tiket_dan_daftar_staf_tidak_membawa_kolom_mentah(): void
// PATCH close (data = model tiket) dan GET /api/portal/tickets sebagai staf: tidak ada 'work_note'
```

- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Implementasi.** `$hidden` di model; di `show`, cabang staf mengisi dua kunci, cabang customer tidak menambah apa pun.
- [ ] **Step 4: Lulus**, lalu jalankan `tests/Feature/Portal` dan `tests/Feature/Ticket` seluruhnya.
- [ ] **Step 5: Commit** `feat(api): jam pengerjaan di detail tiket staf, tersembunyi dari customer`

### Task 3: SLA dua arah memakai jam pengerjaan (API)

**Files:**
- Modify: `kosalla-api/app/Services/Sla/SlaReportService.php` (`ticketTurns`, `assessment`, `summary`; query `assessment` ikut mengambil `work_minutes`, `is_internal`, `updated_at`)
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalSlaController.php` (`ticket`: tambah `target_minutes`)
- Test: `kosalla-api/tests/Feature/Sla/WorkHoursSlaTest.php`

**Interfaces:**
- Produces:
  - `SlaReportService::usesWorkHours(Ticket $t): bool` — ditutup, bukan internal, `work_minutes !== null`.
  - Giliran manual: `['side'=>'viriya','start'=>$closedIso,'end'=>$closedIso,'running'=>false,'minutes'=>work_minutes,'target_minutes'=>$set->targetMinutes('viriya'),'status'=>'on_time'|'late','manual'=>true]`.
  - `ticketTurns`: bila `usesWorkHours` → `[giliranManual, ...giliranAsli]`, tiap giliran asli `status` = `not_scored` dan `replaced` = true.
  - `assessment`: per tiket `usesWorkHours` hanya giliran manual (sisi viriya), masuk bila waktu tutup ≥ awal rentang. `summary()` sisi viriya menambah kunci `manual` (int); sisi customer juga punya `manual` = 0 supaya bentuknya sama.
  - `GET portal/tickets/{ticket}/sla` → tambah `target_minutes: {viriya:int, customer:int}`.

- [ ] **Step 1: Tes gagal** (setUp seperti `SlaRunningTurnTest`: `SlaSetting` viriya 4 jam, customer 2 hari, `business_hours` true untuk membuktikan jam manual tidak dipotong; `setTestNow` UTC).

```php
public function test_tiket_berjam_manual_menjadi_satu_giliran_viriya(): void
// tiket: dibuat Senin 09.00 WIB, staf membalas 09.03, customer membalas 09.05, ditutup 09.07, work_minutes 210
// GET sla: turns[0] = side viriya, minutes 210, target_minutes 240, status on_time, manual true
// semua turns[1..] status not_scored dan replaced true; target_minutes.viriya === 240

public function test_tepat_di_target_tepat_waktu_satu_menit_lebih_lewat(): void
// 240 → on_time; 241 → late

public function test_jam_akhir_pekan_tidak_dipotong_jam_kerja(): void
// business_hours true, work_date Sabtu, work_minutes 300 → minutes 300 (late), bukan 0

public function test_penilaian_per_organisasi_memakai_giliran_manual_saja(): void
// org punya 1 tiket manual (210) yang giliran aslinya: viriya 3 menit (on_time), customer 2 menit
// assessment: viriya.turns 1, on_time 1, avg_minutes 210, manual 1; customer.turns 0, manual 0

public function test_tiket_manual_di_luar_rentang_tidak_dihitung(): void
// closed_at 40 hari lalu, days=30 → viriya.turns 0

public function test_tiket_tertutup_tanpa_jam_pengerjaan_tetap_per_giliran(): void
// work_minutes null → turns tanpa manual/replaced; assessment menghitung giliran aslinya

public function test_tiket_terbuka_belum_memakai_jam_pengerjaan_sampai_ditutup(): void
// tiket open dengan work_minutes 210 → turns biasa (ada yang running), tanpa manual; runningTurns() dan overdue() tidak berubah
// setelah ditutup (PATCH close) → turns[0].manual true, minutes 210
public function test_tiket_internal_mengabaikan_work_minutes(): void
```

- [ ] **Step 2: Gagal dulu.**
- [ ] **Step 3: Implementasi** di `SlaReportService` (satu metode privat pembuat giliran manual, dipakai `ticketTurns` dan `assessment`). `runningTurns`, `overdue`, `messages`, dan `SlaTurnService` tidak disentuh.
- [ ] **Step 4: Lulus**, lalu `tests/Feature/Penugasan/SlaTwoWayTest.php`, `HoldReminderTest.php`, `tests/Feature/Sla`, `tests/Unit/SlaTurnServiceTest.php`, `tests/Feature/Notification/CeoDigestTest.php`.
- [ ] **Step 5: Commit** `feat(api): SLA dua arah menilai tiket dari jam pengerjaan`

### Task 4: SLA lama, dashboard Admin, dan Excel (API)

**Files:**
- Modify: `kosalla-api/app/Services/TicketSlaService.php` (`forTicket`, `summary`)
- Modify: `kosalla-api/app/Http/Controllers/Api/TicketController.php` (`adminIndex` ±baris 142; pastikan query `adminIndex` dan `exportReport` memuat `work_minutes`)
- Modify: `kosalla-api/app/Exports/Sheets/DataTiketSheet.php` (kolom ke-11 + gaya/lebar kolom yang mengikuti jumlah kolom)
- Test: `kosalla-api/tests/Feature/Service/TicketSlaServiceTest.php`, `tests/Feature/Admin/TicketControllerTest.php`, `tests/Feature/Export/TicketReportExportTest.php` (tambah tes, jangan ubah yang ada)

**Interfaces:**
- Produces: `forTicket()` menambah kunci `duration_manual: bool`. Untuk tiket `closed` dengan `work_minutes !== null` dan bukan internal: `duration_ms = work_minutes * 60000`, `breached = duration_ms > targetMs`. `summary()` memakai durasi yang sama. Baris `adminIndex` mendapat atribut `duration_manual`. Excel: kepala kolom baru paling kanan `'Durasi diisi manual'`, isi `'Ya'` atau `''`.

- [ ] **Step 1: Tes gagal**

```php
// TicketSlaServiceTest
public function test_jam_pengerjaan_menggantikan_durasi_tiket_tertutup(): void
// target 4 jam; tiket closed, created→closed 7 menit, work_minutes 300
// forTicket: duration_ms 18_000_000, breached true, sla_status 'breached', duration_manual true
// tiket closed tanpa work_minutes: duration_manual false, duration_ms 420_000
public function test_ringkasan_memakai_jam_pengerjaan(): void
// dua tiket closed: manual 300 menit + biasa 60 menit → within_sla 1, breached_sla 1, avg_ms = (18_000_000 + 3_600_000) / 2
public function test_tiket_terbuka_mengabaikan_jam_pengerjaan(): void

// TicketControllerTest
public function test_admin_index_membawa_duration_manual(): void
// baris tiket manual: duration_ms 18_000_000, duration_manual true; json tidak mengandung 'work_note'

// TicketReportExportTest
public function test_lembar_data_tiket_punya_kolom_durasi_diisi_manual(): void
// baris kepala berakhir 'Durasi diisi manual'; baris tiket manual berakhir 'Ya', tiket biasa ''
```

- [ ] **Step 2: Gagal dulu.**
- [ ] **Step 3: Implementasi.** Satu metode privat di `TicketSlaService` yang mengembalikan durasi tertutup (manual atau `closed_at − created_at`), dipakai `forTicket` dan `summary`.
- [ ] **Step 4: Lulus**, lalu ketiga berkas tes itu seluruhnya.
- [ ] **Step 5: Commit** `feat(api): dashboard Admin dan Excel memakai jam pengerjaan`

### Task 5: Filter tahun di daftar tiket (API)

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php` (`index`: setelah cakupan organisasi staf, sebelum `stageCounts`)
- Test: `kosalla-api/tests/Feature/Portal/TicketYearFilterTest.php`

**Interfaces:**
- Produces: `GET /api/portal/tickets?year=YYYY`; jawaban paginator mendapat kunci `years: int[]` (menurun). Nilai `year` tidak sah → 422 `{message: "Tahun tidak dikenali."}`.

- [ ] **Step 1: Tes gagal** (`setTestNow('2027-01-05 03:00:00', 'UTC')`)

```php
public function test_menyaring_menurut_tahun_waktu_jakarta(): void
// A dibuat 2026-12-31 16:30:00 UTC (23.30 WIB 31 Des) ; B dibuat 2026-12-31 17:10:00 UTC (00.10 WIB 1 Jan 2027)
// year=2026 → hanya A; year=2027 → hanya B; tanpa year → keduanya
public function test_daftar_tahun_dari_tiket_tertua_sampai_tahun_berjalan(): void
// tiket 2025 dan 2026 saja, sekarang 2027 → years === [2027, 2026, 2025]; tidak berubah saat year/status/q diisi
public function test_hitungan_tahap_mengikuti_tahun(): void
// year=2026 → stage_counts.semua === jumlah tiket 2026 (pakai nama kunci yang dikirim index saat ini)
public function test_tahun_tidak_sah_ditolak(): void   // year=abc, 1999, 2101 → 422
public function test_staf_hanya_melihat_tahun_dari_organisasi_yang_dipegangnya(): void
// org lain punya tiket 2024, staf tidak memegangnya → 2024 tidak ada di years
```

- [ ] **Step 2: Gagal dulu.**
- [ ] **Step 3: Implementasi.** Batas tahun: `CarbonImmutable::create($year, 1, 1, 0, 0, 0, 'Asia/Jakarta')` sampai tahun berikutnya, dibandingkan ke `created_at` (UTC). `years` dihitung dari salinan query yang sudah dibatasi organisasi/cakupan staf tetapi belum kena `status`/`priority`/`category`/`q`/`year`/`stage`: ambil `min(created_at)`, ubah ke WIB, lalu `range(tahunBerjalanWIB, tahunTertua)`; tanpa tiket → `[tahunBerjalan]`.
- [ ] **Step 4: Lulus**, lalu `tests/Feature/Portal` seluruhnya.
- [ ] **Step 5: Commit** `feat(api): filter tahun di daftar tiket portal`

### Task 6: Kotak "Ditangani", dialog, kartu SLA (web)

**Files:**
- Create: `apps/client/src/lib/work-hours.ts` (+ `work-hours.test.ts`)
- Create: `apps/client/src/components/portal/WorkHoursDialog.tsx` (+ `.test.tsx`)
- Modify: `apps/client/src/lib/ticket-facts.ts`, `apps/client/src/components/portal/TicketFacts.tsx` (+ tes keduanya)
- Modify: `apps/client/src/lib/sla.ts`, `apps/client/src/components/portal/TicketSlaCard.tsx` (+ tes)
- Modify: `apps/client/src/app/portal/tickets/[id]/page.tsx` (+ `page.test.tsx`)

**Interfaces:**
- Consumes: API Task 1–3.
- Produces:
  - `lib/work-hours.ts`: `type TicketWork = { minutes: number; date: string | null; note: string | null; by_name: string | null; at: string | null }`; `saveWorkHours(ticketId, { minutes, work_date?, note? }): Promise<TicketWork>`; `clearWorkHours(ticketId): Promise<void>`; `QUICK_MINUTES = [30, 60, 120, 180, 240]`; `MAX_MINUTES = 59999`.
  - `lib/sla.ts`: `SlaTurn` + `manual?: boolean; replaced?: boolean`; `TicketSla` + `target_minutes?: { viriya: number; customer: number }`; `SlaSideSummary` + `manual?: number`.
  - `ticket-facts.ts`: `TicketFactInput` + `work?: { minutes: number } | null`; `TicketFact` + `note?: string` dan `action?: "isi" | "ubah"`; parameter baru `canSetWorkHours: boolean` (bawaan false).
  - `TicketFacts` prop baru `onWorkHours?: () => void`.
  - `WorkHoursDialog` props `{ open, ticketId, initial: TicketWork | null, targetMinutes: number | null, onClose(), onSaved() }`.

- [ ] **Step 1: Tes gagal — `ticket-facts.test.ts`** (kotak pertama, tiket ditutup 7 menit setelah dibuat)

```ts
// tiket tertutup, work 210 → { label:"Ditangani", value:"3 jam 30 menit", detail:"· diisi manual", note:"Tercatat di tiket: 7 menit." } TANPA action, walau canSetWorkHours true
// tiket tertutup, work kosong → { label:"Ditangani", value:"7 menit" } tanpa note/action
// customer (viewerIsStaff false) walau work terisi → { value:"7 menit" } tanpa note/action/detail
// tiket terbuka, boleh mengisi, belum diisi → label "Terbuka", note "Dikerjakan di luar tiket?", action "isi"
// tiket terbuka, sudah diisi 210, boleh mengisi → label "Terbuka", note "Jam pengerjaan: 3 jam 30 menit, dipakai setelah tiket ditutup.", action "ubah"
// tiket terbuka, sudah diisi 210, tidak boleh mengisi → note sama, tanpa action
// tiket terbuka, customer → tanpa note/action
```

- [ ] **Step 2: Tes gagal — `TicketFacts.test.tsx`**: `action:"isi"` → tombol bernama "Isi jam pengerjaan" memanggil `onWorkHours`; `action:"ubah"` → tombol "Ubah"; tanpa `onWorkHours` tombol tidak dirender; `note` tampil.
- [ ] **Step 3: Tes gagal — `WorkHoursDialog.test.tsx`**

```ts
// judul "Jam pengerjaan"; keterangan memuat "Hanya terlihat oleh staf Viriya."
// klik "3 jam" → isian jam 3, menit 0; ketik jam 3 menit 30, targetMinutes 240 → "3 jam 30 menit dari target 4 jam" + "Tepat waktu"
// jam 5 → "Lewat target"; targetMinutes null → baris pembanding tidak ada
// jam 0 menit 0 → tombol "Simpan jam pengerjaan" mati
// simpan → saveWorkHours(id, { minutes: 210, work_date: "2026-12-26", note: "…" }) lalu onSaved
// gagal simpan → pesan dari server tampil, dialog tetap terbuka
// initial terisi → isian terisi + tombol "Hapus jam pengerjaan"; klik → tampil penegasan "Hapus jam pengerjaan tiket ini?" + "Ya, hapus"; klik → clearWorkHours lalu onSaved
// Batal dan Escape → onClose
```

- [ ] **Step 4: Tes gagal — `TicketSlaCard.test.tsx`**: giliran `manual` → judul baris "Jam pengerjaan", lama "3 jam 30 menit", status "Tepat waktu"; giliran `replaced` → "Tidak dinilai, digantikan jam pengerjaan".
- [ ] **Step 5: Tes gagal — `page.test.tsx`**: detail staf tiket terbuka dengan `can_set_work_hours: true` → klik "Isi jam pengerjaan" membuka dialog; tiket tertutup tidak punya tombol itu; setelah `onSaved` halaman memuat ulang tiket dan menaikkan kunci muat-ulang kartu SLA dan riwayat; detail customer tidak punya tombol itu.
- [ ] **Step 6: Jalankan kelima berkas, pastikan gagal.**
- [ ] **Step 7: Implementasi.** Tampilan mengikuti mockup v2 dan komponen dialog yang sudah dipakai halaman ini (pola `ui/dialog` yang sama dengan dialog Ganti PIC). Lama ditulis dengan `durationLabel` (`lib/sla.ts`). Baris manual di kartu SLA: baris kedua berisi tanggal dikerjakan (bila ada), lama, dan "diisi {by_name}" — `TicketSlaCard` menerima prop baru `work?: TicketWork | null` dari halaman. Target dialog dari `target_minutes.viriya` (halaman mengambilnya lewat `getTicketSla` yang sama; gagal → null).
- [ ] **Step 8: Lulus**, lalu `pnpm exec tsc --noEmit -p .`.
- [ ] **Step 9: Commit** `feat(web): isi jam pengerjaan di detail tiket staf`

### Task 7: Penilaian SLA dan dashboard Admin (web)

**Files:**
- Modify: `apps/client/src/components/portal/SlaBoard.tsx` (+ `SlaBoard.test.tsx`)
- Modify: `apps/client/src/lib/dashboard.ts` dan komponen tabel tiket dashboard Admin yang menampilkan durasi (cari pemakai `durationMs`) (+ tesnya)

**Interfaces:**
- Consumes: `SlaSideSummary.manual`, atribut baris `duration_manual`.
- Produces: `dashboard.ts` meneruskan `durationManual: boolean` per baris.

- [ ] **Step 1: Tes gagal**: baris organisasi dengan `viriya.manual: 2` menampilkan "2 dari jam pengerjaan"; `manual` 0/undefined tidak menampilkannya. Baris dashboard dengan `duration_manual: true` menampilkan "diisi manual" di sel durasi.
- [ ] **Step 2: Gagal dulu.**
- [ ] **Step 3: Implementasi** (teks kecil abu-abu di bawah angka, tanpa warna baru).
- [ ] **Step 4: Lulus + tsc.**
- [ ] **Step 5: Commit** `feat(web): tanda jam pengerjaan di Penilaian SLA dan dashboard Admin`

### Task 8: Pilihan tahun di daftar tiket staf (web)

**Files:**
- Modify: `apps/client/src/app/portal/tickets/page.tsx` (+ `page.test.tsx`)

**Interfaces:**
- Consumes: `year` dan `years` dari Task 5.

- [ ] **Step 1: Tes gagal**

```ts
// jawaban memuat years [2027, 2026] → select berlabel "Tahun" berisi "Semua tahun", "2027", "2026"; nilai awal "Semua tahun"
// awal: tidak ada panggilan /portal/tickets yang memuat "year="
// pilih 2026 → panggilan daftar DAN panggilan angka (per_page=500) memuat "year=2026"; halaman kembali ke 1
// pilih "Semua tahun" lagi → parameter year hilang
// tahun terpilih 2025 lalu jawaban berikutnya (ganti organisasi) years [2027, 2026] → pilihan kembali ke "Semua tahun"
// jawaban tanpa years (server lama) → select hanya berisi "Semua tahun"
```

- [ ] **Step 2: Gagal dulu.**
- [ ] **Step 3: Implementasi.** Select ditaruh tepat setelah pilihan organisasi di bilah filter, gaya kelas sama dengan pilihan organisasi.
- [ ] **Step 4: Lulus + tsc.**
- [ ] **Step 5: Commit** `feat(web): pilihan tahun di daftar tiket staf`

### Task 9: Pemeriksaan akhir

- [ ] **Step 1:** Seluruh tes API (empat bagian paralel, `s0..s3`) → semua lulus; catat jumlahnya.
- [ ] **Step 2:** Seluruh tes web (`vitest run`), `tsc --noEmit`, `pnpm -C apps/client build` → exit 0.
- [ ] **Step 3:** Coba di browser lokal (Claude in Chrome), data uji dipulihkan sesudahnya:
  - PIC pada tiket TERBUKA: isi 3 jam 30 menit → kotak "Terbuka" menulis jamnya, riwayat bertambah, kartu SLA tetap per giliran; ubah ke 5 jam; hapus; isi lagi 3 jam 30 menit.
  - Tutup tiket itu → kotak "Ditangani" menulis "3 jam 30 menit · diisi manual" tanpa tombol, kartu SLA berganti ke baris "Jam pengerjaan · Tepat waktu"; PUT langsung ke API → 422.
  - Staf lain di divisi yang sama: melihat nilainya, tanpa tombol.
  - Customer: kotak dan riwayat tidak memuat jam pengerjaan; periksa juga isi jawaban jaringan.
  - Superadmin/CEO: Penilaian SLA menampilkan "N dari jam pengerjaan".
  - Daftar tiket: pilih tahun, angka dan tab berubah; lebar 390 px tanpa gulir samping di bilah filter.
- [ ] **Step 4:** Catat hasil di `.superpowers/sdd/progress.md`.
