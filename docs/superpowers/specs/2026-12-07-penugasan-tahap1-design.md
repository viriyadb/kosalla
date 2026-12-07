# Paket penugasan tahap 1: Riwayat tiket (fitur 11) + PIC otomatis (fitur 9) — desain

Status: keputusan terkunci di memori `kosalla-phase2-scope.md` (bagian "Paket penugasan (dibahas 2026-11-13)", "ACC 2026-11-25, dua penyesuaian", "Masuk tahap 2"). Nomor lama di memori: 1 PIC otomatis = 9, 2 Ketersediaan = 10, 3 Riwayat = 11.
Mockup acuan: `docs/kosalla-fase-2/prototipe/13-mockup-gelombang-2.html` (checkout utama), layar `f1` (PIC otomatis) dan `f3` (Riwayat tiket), serta `1-penugasan.html`.
Branch: `feat/penugasan` (lokal). Tahap berikutnya di branch yang sama: 10 Ketersediaan PIC, 13 Tiket Saya, 12 Routing via PM, 14 Mention, 15 Role CEO. Tidak dibangun di sini, tapi datanya disiapkan.

Keputusan yang belum tercakup keputusan user ditandai **(keputusan Claude)**.

## Kenapa

Sekarang tiket "dipegang" Team Lead pemegang produk, tapi praktiknya seluruh tim mengerjakan tanpa pemegang jelas: email tiket baru dikirim ke semua anggota tim, semua viriyastaff bisa menutup tiket apa pun, dan lempar tiket hanya menimpa `assigned_to` tanpa jejak. Tahap ini memberi setiap tiket satu PIC yang dipilih adil oleh sistem, dan mencatat setiap perubahan penting di riwayat tiket.

## Tujuan

- Setiap tiket baru yang punya divisi mendapat satu PIC dari divisi itu, dipilih otomatis dengan alasan yang bisa dibaca.
- Riwayat tiket (timeline) mencatat: dibuat, masuk divisi, PIC dipilih otomatis (dengan alasan), menunggu PIC, PIC diganti (oleh siapa + alasan), dilempar ke divisi lain (dengan alasan), ditutup oleh siapa, dibuka kembali.
- Hanya Team Lead divisi yang bisa mengganti PIC (wajib alasan). Hanya PIC atau Team Lead divisi yang bisa menutup tiket.
- Email tiket baru di sisi Viriya cukup ke PIC, bukan seluruh tim.
- Viriyastaff tanpa tim tidak melihat tiket.

## Bukan tujuan

- Ketersediaan PIC (cuti s.d. tanggal, alihkan tiket aktif) — fitur 10, tahap 2. Di sini hanya disiapkan titik sambungnya.
- Routing via PM / entitas Proyek (fitur 12), Tiket Saya (13), Mention (14), Role CEO (15), Lonceng (16).
- Mengisi riwayat mundur untuk tiket lama (mockup: "Tiket lama tidak punya riwayat (tidak diisi mundur)").
- Mengubah siapa yang boleh melempar tiket (tetap Team Lead tim penanganan + superadmin).
- Mengubah penerima email balasan, catatan internal, dan tiket ditutup (fitur 17: "pengiriman semua sama seperti sekarang").
- Mengubah perilaku superadmin.

## Gagal kalau (anti-goal)

- Dua tiket yang dibuat bersamaan untuk divisi yang sama selalu jatuh ke orang yang sama padahal ada anggota lain dengan beban sama (pemilihan tidak dikunci).
- Sweep langsung menugaskan ratusan tiket lama saat deploy.
- Customer melihat alasan internal (alasan ganti PIC, tabel kandidat, catatan lempar, nama divisi).
- Tiket tanpa divisi (produk tanpa tim) jadi tidak diberitahukan ke staf mana pun.
- Viriyastaff tanpa tim masih bisa membuka detail tiket lewat URL langsung.

## Kondisi kode sekarang (fakta, dicek 2026-12-07 di `origin/main` 54da985)

- `PortalTicketController::store`: FE mengirim `assigned_to` = Team Lead hasil `GET /portal/product-team-lead` (rantai `inventory_item → master_products.team_group_id → organization_team_groups → team lead aktif`, `ProductHandlerService`). Server memvalidasi `assigned_to` harus Team Lead team produk. `tickets.team_group_id` **tidak diisi**.
- Email tiket baru (`TicketCreatedNotification`): `NotificationRecipientService::getRecipientsForTicket` = anggota aktif **semua tim yang di-attach ke organisasi** + semua user organisasi tiket + pembuat + assignee. Fallback: org tanpa tim → semua viriyastaff.
- `TicketController::store` (admin, superadmin saja) membuat tiket tanpa `assigned_to`, email sama.
- `TicketCloseController::close` (`PATCH /tickets/{id}/close`, middleware `viriyastaff,superadmin`): siapa pun viriyastaff boleh menutup. Mengisi `status=closed`, `closed_at`, `closed_by`. Email tutup ke penerima yang sama dengan tiket baru.
- `TicketStatusController::update` (`PATCH /tickets/{id}/status`, tidak dipakai FE, otorisasi Spatie `engineer-manager|engineer-staff|super-admin`) bisa menutup, membuka kembali, dan menimpa `team_group_id`/`assigned_to`.
- `PortalTicketTransferController::transfer`: hanya Team Lead tim penanganan (atau superadmin). `assigned_to` → Team Lead tim tujuan; `team_group_id` TETAP; jejak hanya di log file. Email ke semua anggota aktif tim tujuan. Tim tujuan wajib punya Team Lead aktif.
- `TicketTransferService::currentHandlingTeamIds`: `team_group_id` kalau terisi, selain itu tim tempat `assigned_to` jadi team-lead aktif.
- `PortalTicketController::index`/`show`: viriyastaff dengan tim aktif dibatasi ke organisasi yang timnya di-attach; **tanpa tim → melihat semua organisasi**.
- `team_group_user`: `role` ∈ `engineer-staff | engineer-manager | team-lead`, `is_active`. Divisi ≈ `team_groups`.
- Kebijakan proyek: migrasi baru tanpa FK constraint, integritas di application layer.
- Tidak ada scheduler (`routes/console.php` kosong). Produksi cPanel: cron queue worker saja; `schedule:run` belum ada (fitur 20 juga butuh).

## Model data

### Tabel baru `ticket_events` (riwayat)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint PK | |
| `ticket_id` | bigint, index | tanpa FK |
| `type` | varchar(40) | lihat daftar di bawah |
| `actor_id` | bigint null | user pelaku; `null` = sistem |
| `from_user_id`, `to_user_id` | bigint null | PIC lama/baru |
| `from_team_group_id`, `to_team_group_id` | bigint null | divisi lama/baru |
| `reason` | varchar(100) null | kategori alasan (mis. `Cuti`) |
| `note` | text null | teks bebas / kalimat alasan sistem |
| `meta` | json null | data tambahan (snapshot kandidat, sumber `create`/`sweep`/`transfer`) |
| `created_at` | timestamp | kapan kejadian |

Index: `(ticket_id, id)`, `(to_user_id, type, created_at)` (untuk "terakhir dapat tiket").

Tipe kejadian (konstanta di `App\Models\TicketEvent`):

| `type` | Kapan | Staf melihat | Customer melihat (keputusan Claude) |
|---|---|---|---|
| `created` | tiket dibuat | "Tiket dibuat oleh X" | sama |
| `distributed` | divisi ditentukan dari produk | "Masuk Divisi Y" + "Dari produk Z" | disembunyikan |
| `pic_auto` | PIC dipilih sistem | "PIC otomatis: X" + kalimat alasan | "Tiket ditangani X" tanpa alasan |
| `pic_waiting` | tidak ada kandidat | "Menunggu PIC di Divisi Y" + alasan | disembunyikan |
| `pic_changed` | Team Lead mengganti PIC | "PIC diganti: A → B" + "Oleh X · alasan: R" + catatan | "Tiket kini ditangani B" |
| `transferred` | dilempar ke divisi lain | "Dilempar ke Divisi Y oleh X" + catatan | disembunyikan (PIC baru tampil lewat `pic_auto`) |
| `closed` | tiket ditutup | "Ditutup oleh X (PIC/Team Lead)" | "Ditutup oleh X" |
| `reopened` | status kembali open | "Dibuka kembali oleh X" | sama |

Customer **boleh** melihat riwayat yang sudah disaring (keputusan Claude; mockup f3 punya mode "Customer"). Penyaringan dilakukan di server, bukan di FE.

### Kolom baru di `tickets`

- `assigned_at` timestamp null — kapan PIC sekarang menerima tiket (dipakai fitur 13 "lama menunggu").
- `assignment_waiting_since` timestamp null, index — terisi saat tiket menunggu PIC; dikosongkan saat PIC terpilih. **Sweep hanya mengambil tiket dengan kolom ini terisi**, jadi tiket lama tidak pernah tersentuh sweep (anti-goal 2).
- `team_group_id` (sudah ada) sekarang **diisi** saat tiket dibuat (= divisi dari produk) dan **berpindah** saat dilempar.

Tidak ada kolom di `users`. "Terakhir dapat tiket" dihitung dari `ticket_events` (`MAX(created_at)` untuk `to_user_id` dengan `type ∈ {pic_auto, pic_changed}`); belum pernah → dianggap paling lama (diutamakan).

## Aturan PIC otomatis (`App\Services\Assignment\PicPicker`)

1. Kandidat = anggota **aktif** (`team_group_user.is_active = true`) divisi tiket, semua peran tim (`team-lead`, `engineer-manager`, `engineer-staff`), dan `users.master_role_id ∈ {1, 2}` (staf Viriya). Team Lead ikut (keputusan user "untuk saat ini"). `engineer-manager` ikut (keputusan Claude).
2. Buang kandidat yang **tidak tersedia** menurut `App\Services\Assignment\AvailabilityChecker` (interface). Tahap 1 memakai `AlwaysAvailable` (semua tersedia). Tahap 2 cukup mengikat implementasi baru di `AppServiceProvider` (tanpa mengubah `PicPicker`).
3. Pilih tiket aktif paling sedikit. Tiket aktif = `tickets.assigned_to = user` dan `status NOT IN ('closed','close')`, **lintas semua divisi dan organisasi** (beban orangnya).
4. Seri → yang paling lama tidak dapat tiket (belum pernah = paling lama).
5. Masih seri → `users.id` terkecil (keputusan Claude, agar hasil pasti).
6. Pemilihan dan penulisan `assigned_to` dilakukan dalam satu transaksi dengan `pg_advisory_xact_lock` per divisi (hanya di Postgres), supaya dua tiket bersamaan membaca beban terbaru (anti-goal 1).

Hasil pemilihan menyimpan snapshot kandidat di `ticket_events.meta.candidates`: `user_id`, `name`, `is_lead`, `active_count`, `last_assigned_at`, `available`, `result` (`Terpilih` / `Beban lebih banyak` / `Seri, lebih baru dapat tiket` / `Tidak tersedia`). Kalimat alasan (`note`), contoh:
- satu-satunya: `Satu-satunya anggota yang tersedia di divisi ini.`
- menang beban: `Tiket aktif paling sedikit (2).`
- menang seri: `Tiket aktif paling sedikit (2), seri dengan 1 orang lain; paling lama tidak dapat tiket.`
- menang urutan terakhir: `Tiket aktif paling sedikit (2), seri dengan 1 orang lain; sama-sama belum pernah dapat tiket, dipilih urutan akun.`

Tidak ada kandidat → `assigned_to = null`, `assignment_waiting_since = now()`, event `pic_waiting` dengan `note` `Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit.`

## Alur

### Tiket baru (portal dan admin)

1. Divisi = `ProductHandlerService::resolveTeamGroup(inventory_item_id, org)` (aturan lama: produk → tim, org harus ter-attach, tim aktif).
2. `assigned_to` dari payload **diabaikan** (keputusan Claude; field tetap diterima agar klien lama tidak 422). FE tidak mengirimnya lagi.
3. Event `created` (actor = pembuat).
4. Ada divisi → `team_group_id` diisi, event `distributed` (actor null, `note` "Dari produk {nama master product}"), lalu PicPicker → `pic_auto` atau `pic_waiting`. Semua di dalam transaksi pembuatan tiket.
5. Tidak ada divisi → hanya `created`. Tiket tanpa PIC seperti sekarang.

### Email tiket baru

- Sisi customer tidak berubah: semua user organisasi tiket + pembuat (perilaku broadcast org).
- Sisi Viriya:
  - ada PIC → **hanya PIC**;
  - ada divisi tapi menunggu PIC → Team Lead aktif divisi itu (keputusan Claude, supaya tiket tidak hilang);
  - tidak ada divisi → perilaku lama (anggota semua tim yang di-attach ke org, fallback semua viriyastaff) (keputusan Claude, anti-goal 4).

### Sweep tiket menunggu

- Command `tickets:assign-waiting`, dijadwalkan **setiap 10 menit** (keputusan Claude; mockup: "Seberapa sering sistem mencoba lagi" = open) dengan `withoutOverlapping()`.
- Mengambil tiket `status` aktif, `assignment_waiting_since IS NOT NULL`, `assigned_to IS NULL`, `team_group_id IS NOT NULL`. Untuk tiap tiket menjalankan PicPicker; berhasil → `pic_auto` (meta `source=sweep`), `assignment_waiting_since = null`, email `TicketAssignedNotification` ke PIC. Gagal → tidak menulis event baru (hindari riwayat penuh "menunggu").
- Butuh cron `* * * * * php artisan schedule:run` di cPanel (lihat Deploy).

### Ganti PIC (Team Lead)

- `GET /api/portal/tickets/{ticket}/pic-candidates` → anggota aktif divisi (staf Viriya) dengan `active_count`, `last_assigned_at`, `is_lead`, `available`, `is_current`. Hanya untuk yang boleh mengganti PIC (lainnya 403).
- `PATCH /api/portal/tickets/{ticket}/pic` body `{ user_id, reason, note? }`.
  - `reason` wajib, salah satu: `Butuh keahlian khusus`, `Beban kerja`, `Cuti`, `Sakit`, `Dinas luar`, `Lainnya` (dari mockup f1). `Lainnya` → `note` wajib. `note` maks 1000.
  - Boleh: Team Lead aktif divisi tiket (`team_group_id`; tiket lama tanpa divisi → `currentHandlingTeamIds`) dan superadmin (keputusan Claude: superadmin tidak berubah, selalu boleh). Selain itu 403 `Hanya Team Lead divisi ini yang bisa mengganti PIC.`
  - Tiket closed → 422 `Tiket sudah ditutup.` Target harus anggota aktif divisi dan staf Viriya → selain itu 422 `PIC baru harus anggota aktif divisi ini.` Target sama dengan PIC sekarang → 422 `Orang ini sudah menjadi PIC.`
  - Berlaku juga untuk tiket yang menunggu PIC (dari `null`). Ketersediaan **tidak** diperiksa saat ganti manual (Team Lead tahu konteks).
  - Tiket lama tanpa `team_group_id`: divisi turunan (tim tempat handler jadi Team Lead) dipakai untuk kandidat dan **ikut disimpan** ke `team_group_id` saat PIC diganti (keputusan Claude, supaya pemeriksaan berikutnya konsisten).
  - Efek: `assigned_to`, `assigned_at = now`, `assignment_waiting_since = null`, `last_activity_at = now`, event `pic_changed`. Email `TicketAssignedNotification` ke PIC baru dan ke PIC lama (versi "dialihkan dari Anda") bila ada.

### Lempar ke divisi lain

- Siapa boleh, validasi tim tujuan, dan syarat tim tujuan punya Team Lead aktif: **tidak berubah**.
- Efek baru: `team_group_id = tujuan`, event `transferred` (from/to team, `note` = alasan), lalu PicPicker di divisi tujuan → `pic_auto` (meta `source=transfer`) atau `pic_waiting`. `assigned_to` = PIC baru atau `null`.
- Email: `TicketTransferredNotification` ke PIC baru saja; kalau menunggu → Team Lead aktif divisi tujuan (keputusan Claude, sama dengan tiket baru).
- Teks dialog FE: "PIC dipilih otomatis di divisi tujuan. Email dikirim ke PIC baru."

### Menutup tiket

- `PATCH /tickets/{id}/close`: boleh PIC (`assigned_to`), Team Lead aktif divisi tiket (tiket lama: `currentHandlingTeamIds`), dan superadmin. Selain itu 403 `Hanya PIC atau Team Lead divisi ini yang bisa menutup tiket.` Tiket yang sudah closed tetap idempoten (200, tanpa event baru).
- Event `closed` (actor, `meta.as` = `pic` / `lead` / `superadmin`).
- `PATCH /tickets/{id}/status`: ke `closed` memakai pemeriksaan yang sama; dari closed ke status lain mencatat `reopened`. Endpoint ini tidak lagi mengubah `assigned_to`/`team_group_id` (keputusan Claude; penugasan hanya lewat Ganti PIC/Lempar agar riwayat utuh). Field tetap diterima, diabaikan.
- Email tutup: tidak berubah.

### Visibilitas

- `GET /portal/tickets` viriyastaff tanpa tim aktif → daftar kosong (`total 0`).
- `GET /portal/tickets/{id}` viriyastaff tanpa tim aktif → 403. Endpoint riwayat dan kandidat memakai penjaga yang sama.
- Superadmin dan custstaff tidak berubah.
- Di luar cakupan (dicatat sebagai open item): endpoint komentar/lampiran masih mengizinkan semua staf internal lintas org.

## API baru / berubah (ringkas)

| Method | Path | Akses |
|---|---|---|
| GET | `/api/portal/tickets/{ticket}/history` | siapa pun yang boleh `show`; customer dapat versi tersaring |
| GET | `/api/portal/tickets/{ticket}/pic-candidates` | Team Lead divisi + superadmin |
| PATCH | `/api/portal/tickets/{ticket}/pic` | Team Lead divisi + superadmin |
| GET | `/api/portal/tickets/{ticket}` | + `team_group` (staf; customer `null`), `assigned_at`, `assignment` (staf; customer `null`), `can_change_pic`, `can_close` (customer selalu `false`) |

Bentuk `history` item: `{ id, type, at, title, detail, actor: {id,name}|null }` — judul dan detail sudah dirender server dalam bahasa Indonesia (satu sumber teks, dipakai juga oleh PDF nanti).

Bentuk `assignment` (staf saja, `null` untuk customer): `{ state: 'auto'|'manual'|'waiting'|'none', team: {id,name}|null, pic: {id,name}|null, at, reason, by: {id,name}|null, candidates: [...]|null }` — diturunkan dari event penugasan terakhir (`pic_auto`/`pic_changed`/`pic_waiting`). Tiket lama tanpa event → `state: 'none'`.

## FE (apps/client)

- `src/lib/ticket-assignment.ts`: tipe + `getTicketHistory`, `getPicCandidates`, `changeTicketPic`, konstanta `PIC_CHANGE_REASONS`, helper `assignmentStateLabel`. Pakai `apiFetch` dari `@/lib/api`.
- `src/components/portal/TicketHistory.tsx`: kartu "Riwayat" (timeline, jumlah kejadian, kosong → "Belum ada riwayat. Tiket yang dibuat sebelum fitur ini tidak punya riwayat.").
- `src/components/portal/TicketAssignmentCard.tsx` (staf saja): divisi, PIC, label mode (Otomatis / Diganti Team Lead / Menunggu PIC), kalimat alasan, tabel kandidat "Alasan pemilihan PIC", tombol **Ganti PIC** (bila `can_change_pic`) membuka dialog: PIC baru (`Nama · N tiket aktif`, Team Lead ditandai), Alasan (select), Catatan (wajib bila Lainnya). Hint: "Pergantian dan alasannya masuk ke riwayat tiket."
- Halaman detail: kartu Penugasan + Riwayat; tombol Close Ticket hanya bila `can_close`; label "Handler" → "PIC"; teks dialog lempar diperbarui.
- Form tiket baru: field "Handler" → "Divisi" (nama tim dari produk) dengan keterangan "PIC dipilih otomatis setelah tiket dikirim"; tidak mengirim `assigned_to`.

## Yang bisa dipakai tahap 2 (kontrak)

- `ticket_events` + `App\Models\TicketEvent::record($ticket, $type, $attrs)` (konstanta tipe, `RECEIVING_TYPES`, `ASSIGNMENT_TYPES`) + `App\Services\TicketHistoryService` (`forStaff`, `forCustomer`, `forUser`; tipe baru cukup ditambah di `staffTitle`/`staffDetail` dan, bila aman untuk customer, `CUSTOMER_TYPES`).
- `App\Services\Assignment\PicPicker`: `pick(int $teamGroupId, ?CarbonInterface $at)` → `PicPickResult` (`teamGroupId`, `user`, `candidates`, `note`); `candidates(int $teamGroupId)` untuk daftar anggota + beban (dipakai layar Ketersediaan fitur 10); `activeCounts(array $userIds)`, `lastAssignedAt(array $userIds)`.
- `App\Services\Assignment\AvailabilityChecker` (interface `unavailable(array $userIds, CarbonInterface $at): array<int,string>` → map user_id ⇒ label status, mis. "Cuti s.d. 28 Nov"), default `AlwaysAvailable`, diikat di `AppServiceProvider::register`. Fitur 10: buat tabel ketersediaan + implementasi baru, ganti binding. Label status otomatis tampil di tabel kandidat ("Tidak tersedia").
- `App\Services\Assignment\TicketAssignmentService`: `assignOnCreate`, `autoAssign($ticket, $source, $recordWaiting = true)`, `transfer`, `changePic`, `mayChangePic`/`canChangePic`, `closeRole`/`canClose`, `isDivisionLead`, `primaryDivisionId`, `summary`. Fitur 10 "alihkan tiket aktif" memanggil `changePic` / `autoAssign` per tiket. Fitur 12 (PM memilih divisi) mengisi `team_group_id`, mencatat event `distributed` dengan actor PM, lalu memanggil `autoAssign`.
- `App\Services\TicketAccessService` (`canView`, `staffOrgIds`) — penjaga akses bersama untuk endpoint tiket baru.
- `tickets.assigned_at` untuk urutan Tiket Saya (13); `tickets_assigned_status_idx` (sudah ada) untuk "tiket aktif saya".

## Deploy

1. `php artisan migrate` (otomatis lewat workflow deploy): 2 migrasi baru, aditif.
2. Tambah cron cPanel: `* * * * * cd /home/<user>/kosalla_app/kosalla-api && php artisan schedule:run >> /dev/null 2>&1` (sweep tiap 10 menit; juga dibutuhkan fitur 20).
3. Tidak ada env baru. Tidak ada backfill.

## Open items

- Frekuensi sweep (10 menit) dan penerima email saat menunggu PIC (Team Lead divisi) — keputusan Claude, minta konfirmasi.
- Tiket tanpa divisi (produk tanpa tim / tanpa produk) tetap tanpa PIC; hanya superadmin yang bisa melempar tiket tanpa tim penanganan. Perlu keputusan siapa yang mendistribusikannya (kandidat: fitur 12 PM).
- Endpoint komentar/lampiran belum memakai penjaga "viriyastaff tanpa tim".
- Kandidat PIC lintas peran `engineer-manager` — keputusan Claude.
- Riwayat di PDF (fitur 6 open item) belum disambung.
