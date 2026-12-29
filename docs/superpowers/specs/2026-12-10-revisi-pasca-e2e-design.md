# Revisi pasca-E2E — SPEC

Tanggal: 2026-12-10 · Branch: `fix/revisi-e2e` (dari `uji/gabungan` e1b6141) · Lokal saja, tidak di-push.

Sumber keputusan: laporan E2E (artifact SfjmkpYWSku3jq1iEG3agQ), keputusan user B1–B15/R3/F3 di
`.superpowers/sdd/progress.md`, mockup tampilan yang disetujui user ("oke udh cocok"):
canvas https://claude.ai/artifact/XYjb5weF4J2FR2ijfjLKhn. Tampilan di mockup = acuan tampilan.

Tidak diubah (keputusan user): F3 (pelaku tetap dapat email atas tindakannya sendiri), B8a (email
mention tetap), B15 (jam customer dihitung sejak balasan pertama). T5 tidak ada di daftar.

Cara kerja: inline (tanpa subagent), TDD per task, commit per task, identitas git user tanpa atribusi
Claude. Di akhir: merge ke `uji/gabungan`, lalu E2E ulang lewat subagent (Claude in Chrome).

---

## Tahap 1 — Email desain baru

### T16 Tiga email lama pakai desain B
Kerangka `x-email.layout` + `x-email.message` / `x-email.data` / `x-email.button` sudah ada di branch
ini. Ubah tiga view polos jadi desain B, pola sama dengan `ticket-transferred`
(`preheader`, `reason`, `EmailFormat::ticketUrl`, `EmailFormat::priorityLabel`).

| Email | Pita | Judul | Isi |
|---|---|---|---|
| `ticket-assigned` audience `new` | "Tiket ditugaskan ke Anda" | subjek tiket | Lead: "Tiket dari **{org}** sekarang Anda pegang sebagai PIC." + "Diatur oleh {nama}" / "Dipilih otomatis oleh sistem". Kotak pesan: isi tiket (deskripsi awal, potongan bersih HTML). Data: Status, Prioritas, Divisi, Pelapor. Alasan (bila ada) di kotak pesan kedua bernama "Alasan". Tombol "Buka tiket". Reason: "Anda menerima email ini karena ditugaskan sebagai PIC tiket ini." |
| `ticket-assigned` audience `old` | "PIC dialihkan" | subjek tiket | Lead: "Tiket ini tidak lagi Anda pegang. PIC sekarang: **{nama}**." Data sama. Reason: "…karena sebelumnya Anda PIC tiket ini." |
| `ticket-mention` | `internal=true` (pita kuning catatan internal) | subjek tiket | Lead: "**{penyebut}** menyebut Anda di catatan internal tiket **{org}**." Kotak pesan versi internal berisi isi catatan (HtmlSanitizer::cleanForEmail, mention disorot). Data: Status, PIC. Reason: "…karena disebut (@) di tiket ini." |
| `contract-reminder` | "Pengingat kontrak" | "{N} kontrak perlu ditindaklanjuti" | Lead: ringkasan hitungan (sudah habis / ≤30 hari / masa pengingat). Tabel kontrak: Organisasi, Nomor (mono), Berakhir, Sisa (pil merah ≤7 hari atau sudah habis, kuning ≤30, abu sisanya), Tindak lanjut. Tombol "Buka daftar kontrak" HANYA untuk superadmin (CEO tanpa tombol, sama seperti sekarang). `noTicket=true`. Reason: "Anda menerima email ini karena terdaftar sebagai Admin atau CEO Kosalla." |

Subjek email tidak diubah (dipakai test & filter kotak masuk). Test: render tiap view (kedua audience),
cek pita/teks kunci ada dan HTML ter-escape; test notifikasi lama tetap hijau.

### F1 Artikel KB ikut di email balasan
`TicketChatNotification` / `emails.ticket-chat`: bila komentar publik punya `articles` (relasi
`ticket_comment_articles`), tampilkan kotak "Artikel yang dilampirkan" setelah kotak pesan: judul
artikel (tautan), "Knowledge Base · {produk}", tautan ke
`{frontend_url}/portal/tutorial/{slug}` (+ `?org_id={org}` untuk penerima staf, sama dengan
`KbArticleCard`). Catatan internal tidak pernah membawa artikel. Test: email balasan dengan 2 artikel
memuat dua judul + dua URL; tanpa artikel kotak tidak muncul.

### B8b Ringkasan harian CEO
Perintah `tickets:ceo-digest`, jadwal tiap hari 17.00 WIB. Tidak dikirim bila hari itu bukan hari
kerja atau tanggal libur menurut `SlaSetting` (workDays/holidayDates). Penerima: `ceos()` yang punya
email. Email per tiket ke CEO tetap seperti sekarang.

Isi (notifikasi baru `CeoDailyDigestNotification`, view `emails.ceo-digest`, desain B, `noTicket`):
- Empat angka: Tiket baru hari ini (created_at hari ini WIB), Selesai hari ini (closed_at hari ini),
  Masih terbuka (belum closed), Lewat target (`SlaReportService::overdue()`).
- "Perlu perhatian" maks. 10 baris, urutan: lewat target (pil merah), menunggu distribusi PM > 2 jam
  kerja (pil kuning "Belum ada PIC"), PIC sedang tidak tersedia (pil abu "PIC cuti/…", label dari
  `UserUnavailability::label()`). Tiket yang sama hanya sekali (kategori pertama menang).
- Tombol "Buka Dashboard" → `{frontend_url}/portal`.
- Bila keempat angka 0 dan daftar kosong tetap dikirim (CEO tahu hari itu sepi) — satu kalimat
  "Tidak ada tiket yang perlu perhatian."

Test: perintah dengan `Carbon::setTestNow` (UTC) pada hari kerja → terkirim ke CEO saja; hari Sabtu /
tanggal libur → tidak terkirim; hitungan benar; daftar tanpa duplikat.

---

## Tahap 2 — Tampilan & bug kecil (tanpa perubahan aturan)

| ID | Perubahan | Lokasi |
|---|---|---|
| F2 | Pesan error form Contracts tampil di bawah kolom yang salah (error 422 per field dari `errors`), pesan umum di dekat tombol simpan; layar bergulir ke error pertama | `app/admin/contracts/page.tsx` |
| T1 | Prioritas tampil Rendah/Normal/Tinggi (helper `priorityLabel` di `lib`, dipakai semua tabel/kartu: Tiket Saya, Distribusi, daftar tiket, HP) | `lib/` + halaman terkait |
| T2 | Ketersediaan PIC: kartu angka hanya untuk Team Lead (akun bukan TL hanya melihat tabel) | `app/portal/availability` |
| T3 | Kartu angka 2×2 di HP (`grid-cols-2`, `lg:grid-cols-4`) di halaman baru fase 2 | Tiket Saya, Distribusi, Ketersediaan, Projects |
| T4 | Kolom Tiket di Tiket Saya tidak menyempit di HP (lihat T6) | `app/portal/my-tickets` |
| T6 | Di layar < md, tabel jadi kartu per baris (nomor, subjek utuh, meta, pil prioritas; aksi di bawah kartu) | Tiket Saya, Distribusi, Ketersediaan, Projects |
| T7 | Dialog Lempar: "Team / Team tujuan / Pilih team" → "Divisi / Divisi tujuan / Pilih divisi" | `app/portal/tickets/[id]/page.tsx` |
| T8 | Subjudul percakapan menghitung balasan publik saja: "{n} balasan · {m} catatan" (catatan hanya untuk staf) | detail tiket |
| T9 | Teks keterangan PIC di form buat tiket tidak terpotong (wrap, tanpa `truncate`); area cerita tumbuh mengikuti isi | `app/portal/tickets/new/page.tsx` |
| T10 | "Ac 2025 Viriya…" dan "© 2025 Kosalla" → `© {tahun berjalan} …` | `login-form.tsx`, `MainLayout.tsx` |
| T11 | Dialog proyek: tombol Batal lalu Simpan, rata kanan (sama dengan dialog lain) | `app/admin/projects` |
| T12 | Penilaian SLA: pesan "Target minimal 1." hilang begitu nilai diperbaiki; untuk CEO radio mode & semua isian `disabled` + tampak abu | komponen pengaturan SLA |
| T13 | Distribusi Tiket: error tampil di baris tiket yang gagal (bukan global); tabel "hari ini" menampilkan subjek (API `done_today[].subject`); kalimat kaki "Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket." | `PortalDistributionController::index`, halaman distribusi |
| T14 | Membuka detail tiket menandai terbaca semua lonceng belum-dibaca milik user untuk tiket itu (endpoint baru `POST portal/inbox/ticket/{ticket}/read`, dipanggil sekali saat halaman dibuka; hitungan lonceng di header ikut diperbarui) | `PortalInboxController`, detail tiket |
| T15 | Akun yang dinonaktifkan saat sedang login melihat "Akun Anda dinonaktifkan. Hubungi admin Viriya." di halaman login (bukan "Sesi Anda sudah berakhir") | lihat di bawah |

T15 detail: saat nonaktif, token TIDAK lagi dihapus (Sanctum callback di AppServiceProvider sudah
menolak token milik akun nonaktif). Saat `AuthenticationException`, `FriendlyApiErrors` memeriksa
bearer token: bila tokennya ada dan pemiliknya nonaktif → 401 `{message: EnsureUserIsActive::MESSAGE,
code: "account_inactive"}`. Saat **diaktifkan kembali**, semua token lama dihapus (sesi lama tidak
hidup lagi). FE: respons 401 ber-`code` `account_inactive` → simpan pesan di sessionStorage, arahkan ke
login, login menampilkan pesan itu sekali. Login dengan password benar tetap 403 + pesan yang sama
(sudah ada). Test API: token akun nonaktif → 401 + code; aktifkan lagi → token lama 401 biasa.

Test web untuk helper baru (priorityLabel, hitungan T8, pemetaan 401) di Vitest.

---

## Tahap 3 — Penugasan & SLA

### B10 Team Lead hanya cadangan PIC otomatis
`PicPicker::compare`: urutan kelayakan = tersedia dulu, **bukan Team Lead dulu**, lalu beban, terlama
tak dapat tiket, id. Jadi Team Lead hanya terpilih bila tak ada anggota non-TL yang tersedia.
Label hasil untuk TL yang kalah karena aturan ini: "Team Lead (cadangan)". Catatan pemilihan bila TL
terpilih: "Tidak ada anggota lain yang tersedia, Team Lead dipilih sebagai cadangan."
Test: divisi TL + anggota (anggota lebih sibuk) → anggota terpilih; anggota cuti → TL terpilih.

### B1 Balasan customer saat PIC tidak tersedia → juga ke Team Lead
Saat customer membalas tiket ber-PIC dan PIC sedang tidak tersedia (`AvailabilityChecker` saat itu):
- Lonceng ke Team Lead divisi tiket (`divisionLeads`), kind `customer_reply_away`, judul
  "Customer membalas · PIC sedang {label}", pesan "{ref} · {PIC} {label}. Balas atau alihkan tiket ini."
  PIC tetap dapat lonceng biasa.
- Email balasan (`TicketChatNotification` yang sama) juga dikirim ke Team Lead itu.
- PIC tersedia → perilaku sekarang.
Test: PIC cuti → TL dapat lonceng + email; PIC tersedia → TL tidak dapat.

### B4 Balasan selain PIC/Team Lead = "Masih kami kerjakan"
Di `TicketCommentController@store`, balasan publik staf dari user yang BUKAN PIC tiket dan BUKAN
Team Lead aktif divisi tiket (termasuk CEO, PM, superadmin, staf lain) disimpan dengan
`sla_hold = true` apa pun isian form. Tiket tanpa PIC: aturan tetap (pengirim dianggap mengerjakan,
tidak dipaksa). FE composer: bila pengguna bukan PIC/TL, kotak "Masih kami kerjakan" tidak ditampilkan
dan muncul keterangan biru (teks mockup). API detail tiket mengirim flag `reply_counts_as_hold`.
Test: CEO membalas → `sla_hold=true`, giliran jadi `work`; PIC membalas tanpa centang → `customer`.

### B3 Pengingat "Masih kami kerjakan" (tidak dinilai)
Kolom baru `sla_settings.hold_reminder_days` (int, default 1, 1–10, diatur Admin di kartu
pengaturan SLA, label "Pengingat bila belum ada kabar ke customer setelah … hari kerja").
Perintah `tickets:hold-reminder` tiap 10 menit: tiket terbuka yang giliran berjalannya `work` dan
lamanya ≥ `hold_reminder_days × minutesPerDay()` menit kerja (mode 24 jam: × 1440) → lonceng sekali
per giliran ke PIC + Team Lead divisi, kind `hold_reminder`, judul "Belum ada kabar ke customer sejak
kemarin" (1 hari) / "…sejak {n} hari kerja" (>1). "Sekali": tidak dikirim bila sudah ada lonceng
`hold_reminder` untuk tiket itu yang dibuat setelah awal giliran. Tidak mengubah status SLA.
Test: work 1 hari kerja → lonceng; dijalankan lagi → tidak dobel; giliran baru → bisa lagi.

### B14 Kartu "Menunggu balasan Anda > 1 hari"
`myTicketStats.waitingOverDay` hanya menghitung tiket dipegang dengan `last_public_from !== "viriya"`
(customer terakhir membalas atau belum ada balasan) dan menunggu ≥ 24 jam. Label kartu: "Menunggu
balasan Anda > 1 hari". Test Vitest.

### B2 Tiket hilang dari "Disebut" setelah menanggapi
`PortalMyTicketsController`: tiket di daftar `mentioned` dibuang bila user menulis komentar apa pun
(publik/internal) di tiket itu SETELAH sebutan terbarunya. Disebut lagi → muncul lagi. Keterangan
kecil di tab (teks mockup). Test API.

### B6 Pengingat PM + kartu "Menunggu distribusi"
- API `portal/my-tickets` menambah `awaiting_distribution`: jumlah + tiket tertua (nomor, subjek,
  prioritas, waiting_since) dari antrean proyek ber-PM user (query sama dengan Distribusi).
- Tiket Saya PM: kartu "Menunggu distribusi" (kuning bila > 0) + baris peringatan dengan tombol
  "Buka Distribusi Tiket" (mockup). Kartu hanya muncul bila user PM proyek mana pun.
- Perintah `tickets:pm-reminder` tiap 10 menit: tiket antrean yang menunggu ≥ 120 menit kerja sejak
  `pm_queued` terakhir → lonceng sekali ke PM, kind `pm_reminder`, judul "Tiket proyek menunggu
  distribusi 2 jam". Sekali per antrean (cek lonceng `pm_reminder` setelah event `pm_queued` terakhir).
- FE lonceng: kind baru (`customer_reply_away`, `hold_reminder`, `pm_reminder`) memakai ikon/warna
  yang sesuai; klik membuka tiket (pm_reminder → halaman Distribusi).
Test: API + perintah (dobel tidak terkirim) + Vitest pemetaan kind.

---

## Tahap 4 — Admin

### B5 Ganti PM proyek
Antrean Distribusi diturunkan dari `projects.pm_user_id`, jadi tiket antrean otomatis ikut PM baru.
Yang ditambah di `AdminProjectController@update` (dalam transaksi), hanya bila `pm_user_id` berubah:
- PM lama → PM baru: tiap tiket antrean dicatat `pm_queued` (to_user = PM baru, note "PM proyek diganti
  dari {lama}") → lonceng `pm_queued` ke PM baru (lewat observer yang sudah ada).
- PM → tanpa PM: tiap tiket antrean diarahkan seperti proyek tanpa PM (divisi produk via
  `resolveTeamGroup` + PIC otomatis), event `distributed` dengan note "PM proyek dilepas". Tiket yang
  produknya tak punya divisi → tetap menunggu PIC seperti sekarang (`pic_waiting`).
- Respons `update` membawa `moved_tickets` (jumlah). FE dialog proyek menampilkan peringatan kuning
  saat PM diubah dan proyek punya tiket antrean (`waiting_count` di payload proyek), teks mockup.
Test: ganti PM → event + lonceng ke PM baru; lepas PM → tiket dapat divisi + PIC.

### B7 Nonaktifkan customer yang masih punya tiket terbuka
`GET admin/users/{user}/open-tickets` → jumlah tiket terbuka yang ia laporkan (`created_by`) + daftar
rekan aktif satu organisasi (custstaff, bukan dirinya). `deactivate` untuk customer dengan tiket
terbuka WAJIB membawa `ticket_action`:
- `move` + `new_reporter_id` (rekan aktif satu org) → `tickets.created_by` diganti, event baru
  `reporter_changed` (actor admin, from/to user, note alasan) — tampil di riwayat staf "Pelapor
  dipindah: A → B"; customer melihat "Pelapor kini {B}".
- `close` → tiap tiket ditutup lewat jalur tutup yang ada dengan catatan "Ditutup karena akun pelapor
  dinonaktifkan: {alasan}" (event `closed`, actor admin).
Tanpa `ticket_action` → 422 "Akun ini masih punya {n} tiket terbuka. Pilih: pindahkan pelapor atau
tutup tiketnya." FE panel Users sesuai mockup (dua pilihan radio, dropdown rekan, tombol
"Pindahkan & nonaktifkan" / "Tutup & nonaktifkan"). Tanpa tiket terbuka → alur sekarang.
Test: tiga jalur + rekan beda org ditolak + rekan nonaktif ditolak.

### B9 Role CEO
- (a) Migrasi: `users.ceo_changed_by` (fk users, null), `users.ceo_changed_at` (timestamp, null).
  `AdminUserController@store/update`: bila nilai `is_ceo` berubah → isi keduanya. Payload user membawa
  `ceo_changed_by_name` + `ceo_changed_at`. FE: mencentang/menghapus centang CEO membuka dialog
  konfirmasi (teks mockup) sebelum disimpan; di bawah centang tampil "Diaktifkan/Dicabut oleh {nama}
  · {tanggal}".
- (b) CEO tidak bisa jadi PM: validasi `AdminProjectController` → "CEO tidak bisa menjadi PM proyek.";
  FE daftar calon PM membuang `is_ceo`. Mencentang CEO pada user yang sedang PM proyek aktif → 422
  "Masih menjadi PM proyek {nama}. Ganti PM dulu."
- (c) Superadmin tetap bisa disebut (@); daftar calon mention menandai `email_only: true` untuk
  superadmin; FE menampilkan label "hanya email".
Test API untuk (a)(b)(c); Vitest untuk filter PM.

### B11 Label Dashboard
`DashboardOverview`: "Waktu Penyelesaian (SLA)" → "Waktu penyelesaian rata-rata (target 4 jam)" (angka
target dari data yang sudah ada / `targetHours()`), tanpa kata SLA.

### B12 Riwayat perubahan pengaturan SLA
Tabel baru `sla_setting_changes` (id, `changed_by` fk users null, `changes` json — daftar
{field, label, from, to}, timestamps). Update pengaturan SLA mencatat satu baris bila ada yang berubah
(tanpa baris bila tidak ada perubahan). GET pengaturan membawa `updated_by_name`, `updated_at`,
`history` (5 terakhir, kalimat siap tampil: "Target Viriya: 4 jam → 8 jam", "Hari kerja: Sen–Sab →
Sen–Jum · jam: 09.30 → 08.00"). FE kartu pengaturan: "Terakhir diubah oleh … · …" + daftar riwayat.
Migrasi ini juga menambah `sla_settings.hold_reminder_days` (B3).
Test: ubah dua field → satu baris riwayat dengan dua perubahan; simpan tanpa perubahan → tak ada baris.

---

## Tahap 5 — Privasi & keamanan

### B13 Customer hanya melihat nama PIC terakhir
`TicketHistoryService::forCustomer`: dari semua event `pic_auto`/`pic_changed`, hanya yang TERAKHIR
menyebut nama ("Ditangani oleh {nama}"); yang sebelumnya menjadi "Ditangani tim Viriya". Event
`transferred` tetap tidak tampil untuk customer. Form buat tiket customer: tidak ada nama divisi
(divisi ditentukan produk/PM); keterangan PIC tanpa nama divisi. Test API riwayat customer.

### R3 Lampiran disimpan privat
- Konstanta `TicketAttachment::DISK = 'local'` (root `storage/app/private`). Semua penulisan lampiran
  (`TicketAttachmentController`, `TicketCommentController`, `PendingUploadService::attach`) memakai
  disk itu; unduh (`TicketAttachmentController@download`) membaca disk privat, jatuh ke disk `public`
  bila file lama belum dipindah; hapus org menghapus di kedua disk.
- Perintah `attachments:make-private`: pindahkan file `ticket_attachments.path` dari disk public ke
  privat (salin → cek ukuran → hapus asal), idempoten, melaporkan jumlah dipindah / sudah privat /
  hilang. Tidak menyentuh logo organisasi atau file lain di disk public.
- Tautan publik `/storage/tickets/...` tidak lagi berfungsi untuk file yang sudah dipindah (memang
  tujuannya); FE sudah memakai `download_url` API.
Test: unggah → file ada di disk privat, tidak di public; unduh file lama di public tetap bisa;
perintah memindahkan dan aman dijalankan dua kali.

---

## Data & deploy

Migrasi baru (2):
1. `2026_12_10_000001_add_ceo_audit_to_users_table` — `ceo_changed_by`, `ceo_changed_at`.
2. `2026_12_10_000002_create_sla_setting_changes_table` — tabel riwayat + `sla_settings.hold_reminder_days`.

Event tiket baru: `reporter_changed`. Jenis lonceng baru: `customer_reply_away`, `hold_reminder`,
`pm_reminder`. Jadwal baru (butuh cron `schedule:run` yang sudah wajib): `tickets:hold-reminder` dan
`tickets:pm-reminder` (tiap 10 menit, withoutOverlapping(10)), `tickets:ceo-digest` (harian 17.00 WIB).

Deploy tambahan: `php artisan migrate`, sekali `php artisan attachments:make-private`.

## Urutan & selesai
Tahap 1 → 5, tiap tahap: test API (`phpunit` via Docker `kosalla-test-pg`) + Vitest + `tsc` hijau,
lint file yang diubah bersih. Setelah tahap 5: merge `fix/revisi-e2e` → `uji/gabungan`, uji ulang E2E
(subagent + Claude in Chrome) untuk F1–F2, T1–T16, B1–B14, R3, lalu update laporan E2E.
