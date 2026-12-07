# Ringkasan tiket: kartu fakta (fitur 1 fase 2) — desain, adendum

Adendum untuk `2026-12-02-ringkasan-tiket-design.md`. Fitur ini dulu bernomor 7, sekarang fitur 1 di mockup gelombang 1. Branch lokal tetap `feat/ringkasan-tiket`.

Acuan tampilan dan teks: `docs/kosalla-fase-2/prototipe/12-mockup-gelombang-1.html`, layar "1 Ringkasan tiket" (kode `f14-facts` / `.tfacts`).

## Kenapa

Baris fakta dari 2 Des dinilai user terlalu sedikit (4 Des: "cuman dikit dikit"). Desain yang disetujui: satu kartu berisi 8 fakta. Semua dihitung otomatis dari data tiket. Tanpa AI, tanpa warna, tanpa peringatan umur. Hanya fakta.

## Tujuan

Kartu 8 sel, 4 kolom di desktop dan 2 kolom di HP. Tiap sel: label kecil huruf besar abu-abu, lalu nilai tebal. Bagian keterangan di dalam nilai ditulis tipis (`<span>` di mockup).

| # | Label | Isi |
|---|---|---|
| 1 | Status | `Open · terbuka <durasi>` atau `Closed · ditangani <durasi>` |
| 2 | Menunggu | `Balasan Viriya · sejak <waktu>` / `Balasan customer · sejak <waktu>` (staf) / `Balasan Anda · sejak <waktu>` (customer) / `–` (tiket tertutup) |
| 3 | Respons pertama | `<durasi> setelah dibuat` atau `Belum ada` |
| 4 | Dibuat | `<waktu> · <nama pembuat>` |
| 5 | Ditutup | `<waktu> · <nama penutup>` atau `–` |
| 6 | Percakapan | `N pesan`, staf: `N pesan · M catatan internal` (hanya kalau M > 0) |
| 7 | Lampiran | `N file · <ukuran total>` atau `Tidak ada` |
| 8 | Pesan terakhir | `<nama (asal)> · <kapan>` atau `–` |

Format durasi dan "kapan" sama dengan SPEC 2 Des (`formatDuration`, `formatAgo`). `<waktu>` = `fmtDate` halaman (id-ID, zona browser).

## Bukan tujuan

- Warna, peringatan, label umur tiket.
- AI atau ringkasan isi percakapan.
- Mengubah percakapan, tabel detail, atau halaman lain.
- Fakta yang berdetak sendiri tiap menit (tetap minor dari 2 Des).

## Gagal kalau

- Customer melihat jumlah, isi, atau waktu catatan internal di kartu (termasuk lewat "Pesan terakhir", "Menunggu", "Respons pertama", "Lampiran").
- Tiket closed (status `closed` atau `close`) tampil "Open" atau "terbuka".
- Kartu tidak berubah setelah membalas atau menutup tiket tanpa memuat ulang halaman.

## Kondisi kode sekarang (dicek 2026-12-07)

- `GET /api/portal/tickets/{id}` (`PortalTicketController::show`): `created_at`, `creator.name`, `closed_at`, `closed_by_name` (2 Des), `status`, dan `attachments[]` lampiran tiket (hanya yang `ticket_comment_id` null) lengkap dengan `size` (byte).
- `GET /api/tickets/{id}/comments` (`TicketCommentController::index`): semua balasan tanpa paging, urut terbaru dulu. Tiap balasan membawa `is_internal`, `user.master_role_id`, `user.master_role`, `user.name`, dan `attachments[]` dengan `size`. Untuk custstaff server sudah membuang `is_internal = true`, jadi lampiran catatan internal juga tidak ikut.
- Balasan pertama staf Viriya bisa dihitung dari daftar balasan. Tidak ada kolom khusus.
- Deskripsi tiket tampil di kartu "Issue Details", bukan di bagian "Conversation".

Kesimpulan: **API tidak perlu diubah.** Semua fakta dihitung di FE dari `ticket` dan `comments` yang sudah dimuat halaman. Ditambah satu test karakterisasi API supaya jaminan "custstaff tidak menerima catatan internal" dan `size` lampiran tidak hilang diam-diam.

## Keputusan

- **Sumber data:** fungsi murni di `apps/client/src/lib/ticket-facts.ts` menggantikan `ticketFacts` lama. Komponen `TicketFacts` menjadi kartu. Kartu dihitung ulang dari `ticket` dan `comments`, jadi ikut berubah setelah `loadTicket()`/`loadComments()`.
- **Tiket dianggap tertutup** kalau `closed_at` ada, atau status `closed` / `close` (ruling ledger 2 Des).
- **Pesan publik** = balasan dengan `is_internal = false`. **Staf Viriya** = `master_role_id` 1/2 atau `master_role` `superadmin`/`viriyastaff` (sama dengan sebelumnya).
- **Pertahanan berlapis untuk customer:** kalau penonton bukan staf, balasan `is_internal` dibuang dulu di FE sebelum apa pun dihitung, walau server sudah menyaringnya.
- **Status:**
  - tertutup → `Closed`; `open` → `Open`; status lain (`in_progress`, `resolved`) → teks status apa adanya, seperti badge di header (keputusan Claude: mockup hanya punya Open/Closed, tapi database mengenal 4 status).
  - keterangan `· terbuka <durasi sampai sekarang>` kalau belum tertutup, `· ditangani <closed_at − created_at>` kalau tertutup.
  - tertutup tanpa `closed_at` (tiket lama) → `Closed` tanpa keterangan.
- **Menunggu:** dari pesan publik terakhir. Pengirim customer → `Balasan Viriya`; pengirim staf → `Balasan customer` (staf) / `Balasan Anda` (customer). Keterangan `· sejak <waktu pesan>`. Belum ada pesan publik → `Balasan Viriya · sejak <waktu dibuat>`. Tiket tertutup → `–`. Catatan internal tidak dihitung, juga untuk staf.
- **Respons pertama:** pesan publik pertama (waktu terkecil) dari staf Viriya. Nilai `<durasi dari dibuat>`, keterangan `setelah dibuat` (tanpa titik tengah, seperti mockup). Belum ada → `Belum ada`.
- **Dibuat:** `<waktu>`, keterangan `· <nama pembuat>` kalau ada.
- **Ditutup:** tertutup dengan `closed_at` → `<waktu>`, keterangan `· <nama penutup>` kalau ada. Tertutup tanpa `closed_at` → `–`, keterangan `· <nama penutup>` kalau ada. Belum tertutup → `–`.
- **Percakapan:** `N pesan` dari jumlah pesan publik (deskripsi tiket tidak dihitung karena tidak tampil di bagian percakapan — keputusan Claude; di mockup pesan pembuka ikut terhitung karena mockup menaruh deskripsi di percakapan). Staf: tambah `· M catatan internal` kalau M > 0. Customer tidak pernah melihat angka ini.
- **Lampiran:** lampiran tiket + lampiran di pesan publik. Lampiran catatan internal **tidak** dihitung, juga untuk staf, supaya angka di kartu sama untuk staf dan customer (keputusan Claude). Ukuran: `≥ 1 MB` → satu desimal koma (`9,0 MB`); di bawahnya `N KB` (dibulatkan, minimal 1). Ada file → `N file · <ukuran>`; tidak ada → `Tidak ada`.
- **Pesan terakhir:** balasan terbaru yang terlihat penonton (staf: termasuk catatan internal; customer: tidak pernah). Nama dan asal seperti SPEC 2 Des (`(Viriya)`, `(customer)`, `(catatan internal)`, customer melihat nama customer tanpa asal). Keterangan `· <kapan>`. Tidak ada balasan → `–` (deskripsi tidak dihitung sebagai pesan — keputusan Claude, konsisten dengan Percakapan).
- **Letak kartu:** blok sendiri selebar konten, tepat di bawah header halaman (judul, status, nomor tiket, tombol), di atas kartu "Subject". Menggantikan baris kecil 2 Des (keputusan Claude: di mockup kartu ada di header tiket tepat di atas percakapan; di halaman asli bagian percakapan ada di bawah 5 kartu lain, jadi kartu ditaruh di atas supaya tetap terbaca tanpa menggulir, sesuai alasan fitur ini).
- **Tampilan:** `rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5`, `grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4`. Label `text-[11px] uppercase tracking-wide text-slate-500`; nilai `text-sm font-semibold text-slate-900 break-words`; keterangan `font-normal text-slate-600`. Struktur `<dl>`/`<dt>`/`<dd>` supaya terbaca pembaca layar. Tanpa warna status.
- **Sebelum `/auth/me` selesai dimuat** penonton dianggap customer (sama dengan 2 Des): arah aman, catatan internal tidak tampil.

## Diserahkan ke builder

- Nama fungsi dan bentuk data keluaran (sel: label, nilai, keterangan opsional).
- Nama test.
