# Paket penugasan tahap 1: Riwayat tiket (fitur 11) + PIC otomatis (fitur 9) — desain

Status: keputusan terkunci di memori `kosalla-phase2-scope.md` (bagian "Paket penugasan (dibahas 2026-11-13)", "ACC 2026-11-25, dua penyesuaian", "Masuk tahap 2"). Nomor lama di memori: 1 PIC otomatis = 9, 2 Ketersediaan = 10, 3 Riwayat = 11.
Mockup acuan: `docs/kosalla-fase-2/prototipe/13-mockup-gelombang-2.html` (checkout utama), layar `f1` (PIC otomatis) dan `f3` (Riwayat tiket), serta `1-penugasan.html`.
Branch: `feat/penugasan` (lokal). Tahap berikutnya di branch yang sama: 10 Ketersediaan PIC, 13 Tiket Saya, 12 Routing via PM, 14 Mention, 15 Role CEO. Tidak dibangun di sini, tapi datanya disiapkan.

Keputusan yang belum tercakup keputusan user ditandai **(keputusan Claude)**. Revisi setelah review 2026-12-07 ditandai di bagian masing-masing.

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

Customer **boleh** melihat riwayat yang sudah disaring (keputusan Claude; mockup f3 punya mode "Customer"). Penyaringan dilakukan di server, bukan di FE. Untuk customer, `actor` kejadian `pic_*` selalu `null` (siapa Team Lead yang mengganti PIC tidak ditampilkan) (keputusan Claude, revisi review).

### Kolom baru di `tickets`

- `assigned_at` timestamp null — kapan PIC sekarang menerima tiket (dipakai fitur 13 "lama menunggu").
- `assignment_waiting_since` timestamp null, index — terisi saat tiket menunggu PIC; dikosongkan saat PIC terpilih. **Sweep hanya mengambil tiket dengan kolom ini terisi**, jadi tiket lama tidak pernah tersentuh sweep (anti-goal 2).
- `team_group_id` (sudah ada) sekarang **diisi** saat tiket dibuat (= divisi dari produk) dan **berpindah** saat dilempar.

Tidak ada kolom di `users`. "Terakhir dapat tiket" dihitung dari `ticket_events` (`MAX(created_at)` untuk `to_user_id` dengan `type ∈ {pic_auto, pic_changed}`); belum pernah → dianggap paling lama (diutamakan).

## Aturan PIC otomatis (`App\Services\Assignment\PicPicker`)

1. Kandidat = anggota **aktif** (`team_group_user.is_active = true`) divisi tiket yang juga **aktif** (`team_groups.is_active = true`; divisi nonaktif → tanpa kandidat, tiket menunggu) (keputusan Claude, revisi review), semua peran tim (`team-lead`, `engineer-manager`, `engineer-staff`), dan `users.master_role_id ∈ {1, 2}` (staf Viriya). Team Lead ikut (keputusan user "untuk saat ini"). `engineer-manager` ikut (keputusan Claude).
2. Buang kandidat yang **tidak tersedia** menurut `App\Services\Assignment\AvailabilityChecker` (interface). Tahap 1 memakai `AlwaysAvailable` (semua tersedia). Tahap 2 cukup mengikat implementasi baru di `AppServiceProvider` (tanpa mengubah `PicPicker`).
3. Pilih tiket aktif paling sedikit. Tiket aktif = `tickets.assigned_to = user` dan `status NOT IN ('closed','close')`, **lintas semua divisi dan organisasi** (beban orangnya).
4. Seri → yang paling lama tidak dapat tiket (belum pernah = paling lama).
5. Masih seri → `users.id` terkecil (keputusan Claude, agar hasil pasti).
6. Pemilihan dan penulisan `assigned_to` dilakukan dalam satu transaksi dengan `pg_advisory_xact_lock` per divisi (hanya di Postgres), supaya dua tiket bersamaan membaca beban terbaru (anti-goal 1). Ada uji yang gagal bila kunci ini dihapus (`AssignmentLockTest`).
7. Semua penulisan penugasan (`autoAssign`, `changePic`, `transfer`) mengunci **baris tiket** dulu (`SELECT ... FOR UPDATE`), membaca ulang, baru memutuskan; urutan kunci selalu baris → divisi (hindari deadlock). Validasi ganti PIC (status closed, PIC sama, izin, keanggotaan) dicek pada baris terkunci (keputusan Claude, revisi review).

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
  - ada divisi tapi menunggu PIC → Team Lead aktif divisi itu (keputusan Claude, supaya tiket tidak hilang); divisi itu tanpa Team Lead aktif → perilaku lama (anggota semua tim yang di-attach ke org, fallback semua viriyastaff) (keputusan Claude, revisi review);
  - tidak ada divisi → perilaku lama (anggota semua tim yang di-attach ke org, fallback semua viriyastaff) (keputusan Claude, anti-goal 4).

### Sweep tiket menunggu

- Command `tickets:assign-waiting`, dijadwalkan **setiap 10 menit** (keputusan Claude; mockup: "Seberapa sering sistem mencoba lagi" = open) dengan `withoutOverlapping(10)` (kunci overlap kedaluwarsa 10 menit, bukan default 24 jam; keputusan Claude, revisi review).
- Mengambil tiket `status` aktif, `assignment_waiting_since IS NOT NULL`, `assigned_to IS NULL`, `team_group_id IS NOT NULL`, per 100 urut `id` (`chunkById`, tanpa `orderBy` lain — urutan lain membuat baris terlewat). Untuk tiap tiket, di dalam transaksi `autoAssign` baris dikunci dan dibaca ulang; bila sejak dimuat tiket sudah ditutup, sudah punya PIC, `assignment_waiting_since` kosong, atau pindah divisi → dilewati tanpa menulis apa pun (keputusan Claude, revisi review). Selain itu menjalankan PicPicker; berhasil → `pic_auto` (meta `source=sweep`), `assignment_waiting_since = null`, email `TicketAssignedNotification` ke PIC. Gagal → tidak menulis event baru (hindari riwayat penuh "menunggu").
- Butuh cron `* * * * * php artisan schedule:run` di cPanel (lihat Deploy).

### Ganti PIC (Team Lead)

- `GET /api/portal/tickets/{ticket}/pic-candidates` → anggota aktif divisi (staf Viriya) dengan `active_count`, `last_assigned_at`, `is_lead`, `available`, `is_current`. Hanya untuk yang boleh mengganti PIC (lainnya 403).
- `PATCH /api/portal/tickets/{ticket}/pic` body `{ user_id, reason, note? }`.
  - `reason` wajib, salah satu: `Butuh keahlian khusus`, `Beban kerja`, `Cuti`, `Sakit`, `Dinas luar`, `Lainnya` (dari mockup f1). `Lainnya` → `note` wajib. `note` maks 1000.
  - Boleh: Team Lead aktif divisi tiket (`team_group_id`; tiket lama tanpa divisi → `currentHandlingTeamIds`) dan superadmin (keputusan Claude: superadmin tidak berubah, selalu boleh). Selain itu 403 `Hanya Team Lead divisi ini yang bisa mengganti PIC.`
  - **Tiket belum terdistribusi** (`team_group_id` NULL dan `assigned_to` NULL) — **keputusan user (2026-12-07)**: Team Lead aktif dari tim **aktif** mana pun yang di-attach ke organisasi tiket (`organization_team_groups`) boleh memilih PIC (alasan wajib, tercatat di riwayat seperti biasa). Kandidat = gabungan anggota aktif tim-tim yang ia pimpin di org itu (tanpa duplikat). Saat PIC dipilih, `team_group_id` diisi tim Team Lead tersebut tempat PIC berada; bila PIC anggota beberapa tim itu → tim ber-id terkecil. Tiket lalu kembali ke alur normal. Riwayat: `distributed` (actor = Team Lead, catatan "Ditetapkan Team Lead saat memilih PIC") lalu `pic_changed` (keputusan Claude: event `distributed` agar divisi terlihat di riwayat). Team Lead tim yang tidak di-attach ke org, tim nonaktif, atau staf biasa → 403. Superadmin tidak berubah (tidak bisa memilih PIC tiket tanpa divisi, kecuali ia juga Team Lead tim itu).
  - Izin dicek ulang pada baris terkunci; bila tiket berubah sejak dicek controller sehingga user tidak lagi berwenang → 422 dengan pesan yang sama (keputusan Claude, revisi review).
  - Tiket closed → 422 `Tiket sudah ditutup.` Target harus anggota aktif divisi dan staf Viriya → selain itu 422 `PIC baru harus anggota aktif divisi ini.` Target sama dengan PIC sekarang → 422 `Orang ini sudah menjadi PIC.`
  - Berlaku juga untuk tiket yang menunggu PIC (dari `null`). Ketersediaan **tidak** diperiksa saat ganti manual (Team Lead tahu konteks).
  - Tiket lama tanpa `team_group_id`: divisi turunan (tim tempat handler jadi Team Lead, **hanya tim yang di-attach ke organisasi tiket, urut id** — keputusan Claude, revisi review) dipakai untuk kandidat dan **ikut disimpan** ke `team_group_id` saat PIC diganti (keputusan Claude, supaya pemeriksaan berikutnya konsisten).
  - Efek: `assigned_to`, `assigned_at = now`, `assignment_waiting_since = null`, `last_activity_at = now`, event `pic_changed`. Email `TicketAssignedNotification` ke PIC baru dan ke PIC lama (versi "dialihkan dari Anda") bila ada.

### Lempar ke divisi lain

- Siapa boleh, validasi tim tujuan, dan syarat tim tujuan punya Team Lead aktif: **tidak berubah**.
- Efek baru: `team_group_id = tujuan`, event `transferred` (from/to team, `note` = alasan), lalu PicPicker di divisi tujuan → `pic_auto` (meta `source=transfer`) atau `pic_waiting`. `assigned_to` = PIC baru atau `null`.
- Email: `TicketTransferredNotification` ke PIC baru saja; kalau menunggu → Team Lead aktif divisi tujuan (keputusan Claude, sama dengan tiket baru).
- Teks dialog FE: "PIC dipilih otomatis di divisi tujuan. Email dikirim ke PIC baru."

### Menutup tiket

- `PATCH /tickets/{id}/close`: boleh PIC (`assigned_to`), Team Lead aktif divisi tiket (tiket lama: `currentHandlingTeamIds`), dan superadmin. Tiket belum terdistribusi (tanpa divisi & tanpa PIC): juga Team Lead aktif tim aktif mana pun yang di-attach ke organisasi tiket (`meta.as = lead`) — **keputusan user (2026-12-07)**. Selain itu 403 `Hanya PIC atau Team Lead divisi ini yang bisa menutup tiket.` Tiket yang sudah closed tetap idempoten (200, tanpa event baru).
- Event `closed` (actor, `meta.as` = `pic` / `lead` / `superadmin`).
- `PATCH /tickets/{id}/status`: memakai penjaga akses `canView` (403 bila tidak boleh melihat tiket); ke `closed` memakai pemeriksaan yang sama; sudah closed lalu diminta `closed` lagi → 200 tanpa perubahan (`closed_at`/`closed_by` penutup pertama tidak ditimpa, tanpa event); dari closed ke status lain mencatat `reopened` (keputusan Claude, revisi review). Endpoint ini tidak lagi mengubah `assigned_to`/`team_group_id` (keputusan Claude; penugasan hanya lewat Ganti PIC/Lempar agar riwayat utuh). Field tetap diterima, diabaikan.
- Email tutup: tidak berubah.

### Visibilitas

- `GET /portal/tickets` viriyastaff tanpa tim aktif → daftar kosong (`total 0`).
- `GET /portal/tickets/{id}` viriyastaff tanpa tim aktif → 403. Endpoint riwayat dan kandidat memakai penjaga yang sama.
- Superadmin dan custstaff tidak berubah.
- Komentar (`GET`/`POST /tickets/{id}/comments`), lampiran (daftar, unggah, unduh) dan `PATCH /tickets/{id}/status`: staf internal memakai `TicketAccessService::canView` yang sama (revisi review). Viriyastaff tanpa tim aktif atau dari tim yang tidak di-attach ke org tiket → 403. Custstaff tidak berubah (wajib org sama).

## API baru / berubah (ringkas)

| Method | Path | Akses |
|---|---|---|
| GET | `/api/portal/tickets/{ticket}/history` | siapa pun yang boleh `show`; customer dapat versi tersaring |
| GET | `/api/portal/tickets/{ticket}/pic-candidates` | Team Lead divisi + superadmin |
| PATCH | `/api/portal/tickets/{ticket}/pic` | Team Lead divisi + superadmin |
| GET | `/api/portal/tickets/{ticket}` | + `team_group` (staf; customer `null`), `assigned_at` (staf saja), `assignment` (staf; customer `null`), `can_change_pic`, `can_close` (customer selalu `false`). Customer **tidak** menerima `team_group_id`, `assigned_at`, `assignment_waiting_since` (juga di `GET /api/portal/tickets`) (keputusan Claude, revisi review) |

Bentuk `history` item: `{ id, type, at, title, detail, actor: {id,name}|null }` — judul dan detail sudah dirender server dalam bahasa Indonesia (satu sumber teks, dipakai juga oleh PDF nanti).

Bentuk `assignment` (staf saja, `null` untuk customer): `{ state: 'auto'|'manual'|'waiting'|'none', team: {id,name}|null, pic: {id,name}|null, at, reason, by: {id,name}|null, candidates: [...]|null }` — diturunkan dari event penugasan terakhir (`pic_auto`/`pic_changed`/`pic_waiting`). Tiket lama tanpa event → `state: 'none'`.

## FE (apps/client)

- `src/lib/ticket-assignment.ts`: tipe + `getTicketHistory`, `getPicCandidates`, `changeTicketPic`, konstanta `PIC_CHANGE_REASONS`, helper `assignmentStateLabel`. Pakai `apiFetch` dari `@/lib/api`.
- `src/components/portal/TicketHistory.tsx`: kartu "Riwayat" (timeline, jumlah kejadian, kosong → "Belum ada riwayat. Tiket yang dibuat sebelum fitur ini tidak punya riwayat.").
- `src/components/portal/TicketAssignmentCard.tsx` (staf saja): divisi, PIC, label mode (Otomatis / Diganti Team Lead / Menunggu PIC), kalimat alasan, tabel kandidat "Alasan pemilihan PIC", tombol **Ganti PIC** (bila `can_change_pic`; label **Pilih PIC** bila tiket belum punya PIC, mis. tiket belum terdistribusi) membuka dialog: PIC baru (`Nama · N tiket aktif`, Team Lead ditandai), Alasan (select), Catatan (wajib bila Lainnya). Hint: "Pergantian dan alasannya masuk ke riwayat tiket."
- Halaman detail: kartu Penugasan + Riwayat; tombol Close Ticket hanya bila `can_close`; label "Handler" → "PIC"; teks dialog lempar diperbarui.
- Form tiket baru: field "Handler" → "Divisi" (nama tim dari produk) dengan keterangan "PIC dipilih otomatis setelah tiket dikirim"; tidak mengirim `assigned_to`.

## Yang bisa dipakai tahap 2 (kontrak)

- `ticket_events` + `App\Models\TicketEvent::record($ticket, $type, $attrs)` (konstanta tipe, `RECEIVING_TYPES`, `ASSIGNMENT_TYPES`) + `App\Services\TicketHistoryService` (`forStaff`, `forCustomer`, `forUser`; tipe baru cukup ditambah di `staffTitle`/`staffDetail` dan, bila aman untuk customer, `CUSTOMER_TYPES`).
- `App\Services\Assignment\PicPicker`: `pick(int $teamGroupId, ?CarbonInterface $at)` → `PicPickResult` (`teamGroupId`, `user`, `candidates`, `note`); `candidates(int $teamGroupId)` / `candidatesInTeams(array $teamGroupIds)` untuk daftar anggota + beban (dipakai layar Ketersediaan fitur 10); `activeCounts(array $userIds)`, `lastAssignedAt(array $userIds)`.
- `App\Services\Assignment\AvailabilityChecker` (interface `unavailable(array $userIds, CarbonInterface $at): array<int,string>` → map user_id ⇒ label status, mis. "Cuti s.d. 28 Nov"), default `AlwaysAvailable`, diikat di `AppServiceProvider::register`. Fitur 10: buat tabel ketersediaan + implementasi baru, ganti binding. Label status otomatis tampil di tabel kandidat ("Tidak tersedia").
- `App\Services\Assignment\TicketAssignmentService`: `assignOnCreate`, `autoAssign($ticket, $source, $recordWaiting = true)`, `transfer`, `changePic`, `mayChangePic`/`canChangePic`, `closeRole`/`canClose`, `isDivisionLead`, `primaryDivisionId`, `isUndistributed`, `orgLeadTeamIds`, `picTeamIds`, `summary`. `autoAssign` mengembalikan `null` hanya untuk `SOURCE_SWEEP` yang dilewati. Fitur 10 "alihkan tiket aktif" memanggil `changePic` / `autoAssign` per tiket. Fitur 12 (PM memilih divisi) mengisi `team_group_id`, mencatat event `distributed` dengan actor PM, lalu memanggil `autoAssign`.
- `App\Services\TicketAccessService` (`canView`, `staffOrgIds`) — penjaga akses bersama untuk endpoint tiket baru.
- `tickets.assigned_at` untuk urutan Tiket Saya (13); `tickets_assigned_status_idx` (sudah ada) untuk "tiket aktif saya".

## Deploy

1. `php artisan migrate` (otomatis lewat workflow deploy): 2 migrasi baru, aditif.
2. Tambah cron cPanel: `* * * * * cd /home/<user>/kosalla_app/kosalla-api && php artisan schedule:run >> /dev/null 2>&1` (sweep tiap 10 menit; juga dibutuhkan fitur 20).
3. Tidak ada env baru. Tidak ada backfill.
4. Cek (read-only) jumlah tiket aktif yang belum terdistribusi — sebelum perubahan ini hanya superadmin yang bisa menutupnya; setelah deploy Team Lead tim aktif yang di-attach ke org tiket bisa menutup dan memilih PIC-nya. Tiket dari org tanpa tim aktif ber-Team Lead tetap hanya bisa ditutup superadmin:

   ```sql
   SELECT count(*) FROM tickets
   WHERE status NOT IN ('closed','close') AND assigned_to IS NULL AND team_group_id IS NULL;
   ```

## Open items

- Frekuensi sweep (10 menit) dan penerima email saat menunggu PIC (Team Lead divisi) — keputusan Claude, minta konfirmasi.
- Tiket tanpa divisi (produk tanpa tim / tanpa produk): **diputuskan user 2026-12-07** — Team Lead tim org boleh menutup dan memilih PIC (lihat "Ganti PIC" dan "Menutup tiket"). Masih terbuka: melempar tiket tanpa tim penanganan tetap hanya superadmin; distribusi oleh PM (fitur 12).
- Tiket lama yang `assigned_to`-nya bukan Team Lead dan tanpa `team_group_id` tidak punya divisi turunan: bisa ditutup PIC-nya/superadmin, tapi PIC-nya tidak bisa diganti siapa pun (perilaku lama, tidak diubah).
- Kandidat PIC lintas peran `engineer-manager` — keputusan Claude.
- Riwayat di PDF (fitur 6 open item) belum disambung.
