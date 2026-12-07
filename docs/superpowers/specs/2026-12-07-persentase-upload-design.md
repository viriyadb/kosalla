# Persentase upload (fitur 8, fase 2; dulu 15) — desain

Status: perilaku disetujui user lewat mockup v12 (permintaan user 1 Des 2026: upload berjalan saat file dilampirkan). Konsekuensi server diterima user; detailnya diputuskan Claude (ditandai "(keputusan Claude)").
Mockup acuan: `docs/kosalla-fase-2/prototipe/12-mockup-gelombang-1.html` di checkout utama, layar "2 Persentase upload" (entri `id: 'f15'` di array FEATURES).

## Kenapa

Sekarang file baru diunggah saat Kirim, bersama pesannya. Tombol hanya berputar tanpa angka. File besar di koneksi lambat terasa macet, dan kalau koneksi putus semua harus diulang dari awal, termasuk pesannya.

## Tujuan

- Upload berjalan begitu file dilampirkan, satu file sekali jalan, dengan persentase dan sisa waktu per file.
- Batalkan per file selama upload. Kalau koneksi putus, file yang gagal bisa dicoba lagi tanpa mengulang file yang sudah selesai.
- Tombol Kirim aktif setelah semua lampiran selesai. Kirim tinggal mengirim pesan dan menautkan lampiran yang sudah terunggah.
- File di atas 10 MB atau jenis yang tidak diizinkan ditolak di browser sebelum diunggah.
- Berlaku di form tiket baru (`/portal/tickets/new`) dan balasan tiket (`/portal/tickets/[id]`).

## Bukan tujuan

- Mengubah aturan server yang sudah ada (ukuran 10 MB, jenis file, maksimal 5 file). Jalur lama `files[]` di `POST /tickets/{ticket}/comments` dan `POST /tickets/{ticket}/attachments` tetap ada dan tidak berubah.
- Upload paralel, lanjut dari titik putus (resumable), atau drag and drop.
- Form tiket Admin (`TicketController::store`). Tidak memakai `AttachmentPicker`.

## Gagal kalau (anti-goal)

- User bisa menautkan, melihat, mengunduh, atau menghapus lampiran sementara milik user lain.
- Lampiran sementara muncul di daftar lampiran tiket, percakapan, hitungan lampiran, atau email.
- Tiket atau balasan tersimpan dengan sebagian lampiran saja (harus semua atau tidak sama sekali).
- File yang tidak pernah dikirim menumpuk di server selamanya.
- Lampiran bisa ditautkan ke tiket yang tidak boleh diakses user (aturan organisasi dan tiket tertutup tetap berlaku).

## Kondisi kode sekarang (fakta, dicek 2026-12-07)

- `kosalla-api/app/Http/Controllers/Api/TicketAttachmentController.php`: `store` menerima `files[]` (maks 5 per permintaan, maks 5 per tiket untuk lampiran tiket `ticket_comment_id` NULL, `max:10240`, `mimes:pdf,png,jpg,jpeg,doc,docx,xls,xlsx,txt,zip`), simpan di disk `public` path `tickets/{ticket}/attachments`. `guardTenant`: superadmin/viriyastaff lintas organisasi, custstaff hanya organisasinya.
- `TicketCommentController::store` menerima `body` (wajib), `is_internal`, `files[]` (maks 5, `max:10240`, tanpa cek jenis), simpan di `tickets/{ticket}/comments/{comment}`. Custstaff ditolak kalau tiket closed. Comment + lampiran dibuat dalam satu transaksi.
- `PortalTicketController::store` (`StoreTicketRequest`) tidak menerima file. Tiket baru dari FE lewat route Next `apps/client/src/app/api/tickets/route.ts`: buat tiket di `POST portal/tickets`, lalu unggah `attachments[]` ke `POST tickets/{id}/attachments` (dua lompatan; kalau unggah gagal, tiket tetap jadi dengan `attachment_warning`).
- Tabel `ticket_attachments`: `ticket_id` NOT NULL (FK cascade), `ticket_comment_id` nullable, `uploaded_by`, `original_name`, `path`, `mime_type`, `size`.
- FE: `apps/client/src/components/portal/AttachmentPicker.tsx` menyimpan `File[]` di state halaman, cek maks 5 file, 10 MB, dan ekstensi (dari commit "Fix: Issue eror upload"). Balasan dikirim lewat `apiUpload` (`fetch` langsung ke Laravel), tiket baru lewat `fetch('/api/tickets')`.
- Token di browser: `localStorage.kosalla_token` atau cookie `kosalla_token` (dibaca `getToken()` di `src/lib/api.ts`).
- Belum ada jadwal (`Schedule`) di `routes/console.php`. Produksi cPanel baru punya cron `queue:work` tiap menit.

## Alur yang disepakati

1. User klik **Lampirkan file…**, memilih satu atau beberapa file.
2. Tiap file dicek di browser: jenis (ekstensi), ukuran 10 MB, dan jumlah maksimal 5. File yang melanggar tidak masuk daftar; pesan merah menyebut alasannya (lihat Teks).
3. File yang lolos masuk antrean. Satu file diunggah sekali jalan. Baris file menampilkan:
   - Mengunggah: `Mengunggah 42% · 3,5 MB dari 8,4 MB · sisa sekitar 12 detik`, bilah progres, tombol **Batalkan**.
   - Menunggu: `Menunggu giliran · 640 KB`, tombol **Batalkan**.
   - Selesai: `Terunggah · 8,4 MB`, tombol **Hapus**.
   - Gagal: pesan merah, tombol **Coba lagi** dan **Hapus**.
4. Kalau lebih dari satu file belum selesai, di bawah daftar tampil `Sisa 2 file · 3,6 MB dari 9,0 MB · sekitar 40 detik lagi`.
5. Koneksi putus saat mengunggah: file yang berjalan gagal (`Koneksi terputus di 42%.`), file yang antre ikut gagal (`Belum terunggah karena koneksi terputus.`). File yang sudah selesai tetap aman. **Coba lagi** memasukkan file itu ke antrean lagi dari 0%.
6. Server menolak satu file (misalnya 422): hanya file itu gagal dengan pesan server, antrean lanjut ke file berikutnya.
7. Tombol Kirim (balasan) / Submit Ticket dan Simpan Draft (tiket baru) nonaktif selama ada file mengunggah atau menunggu (label `Menunggu lampiran…`), dan selama ada file gagal (pesan `Ada lampiran yang gagal. Klik Coba lagi atau Hapus sebelum mengirim.`).
8. Kirim mengirim pesan/tiket beserta daftar id lampiran yang sudah terunggah. Server menautkan semuanya dalam transaksi yang sama dengan pembuatan tiket/balasan.
9. Lampiran yang tidak jadi dikirim dibersihkan berlapis: (a) halaman ditinggal (pindah halaman, refresh, tutup tab) → browser mengirim `DELETE` keepalive untuk lampiran yang sudah terunggah tapi belum dikirim; (b) server membuang lampiran sementara tertua kalau user melebihi batas (lihat `POST /api/uploads`); (c) jadwal server menghapus sisanya setelah 24 jam. (keputusan Claude)
10. Kirim ditolak karena sebagian lampiran sudah tidak ada di server (kedaluwarsa, dibersihkan, atau terbuang batas): file itu ditandai gagal `Lampiran sudah kedaluwarsa di server. Klik Coba lagi untuk mengunggah ulang.`; **Coba lagi** mengunggah ulang dari file yang masih ada di browser. File lain tetap `Terunggah`. (keputusan Claude)

## API

### Tabel baru `pending_uploads` (keputusan Claude)

Tabel terpisah, bukan baris `ticket_attachments` dengan `ticket_id` NULL. Alasannya: semua query lampiran yang ada memfilter `ticket_id`, jadi lampiran sementara di tabel lain tidak mungkin ikut tampil di mana pun tanpa mengubah query lama.

Kolom: `id`, `user_id` (FK users, cascade on delete), `original_name` (255), `path` (500), `mime_type` (150, nullable), `size` (unsigned big int), `timestamps`. Index `user_id`, `created_at`.

File sementara disimpan di disk **`local`** (privat, `storage/app/private`), path `pending-uploads/{user_id}/…` (nama acak bawaan Laravel). Tidak ada URL publik ke file sementara. Saat ditautkan, file dipindah ke disk `public` di path yang sama seperti sekarang (`tickets/{ticket}/attachments` atau `tickets/{ticket}/comments/{comment}`). (keputusan Claude)

### `POST /api/uploads`

- Grup `auth:sanctum` + `master_role:custstaff,viriyastaff,superadmin` (sama dengan rute lampiran).
- Body multipart: `file` (satu file).
- Validasi: `required|file|max:10240|mimes:pdf,png,jpg,jpeg,doc,docx,xls,xlsx,txt,zip` (daftar jenis sama dengan `TicketAttachmentController::store` dan cek browser). Catatan: jalur lama balasan (`files[]`) tidak mengecek jenis di server; jalur baru memakai aturan lampiran tiket. Browser sudah menolak jenis lain sejak commit "Fix: Issue eror upload", jadi tidak ada perubahan yang terlihat user. (keputusan Claude)
- Batas: maksimal **20** lampiran sementara per user (`PendingUploadService::MAX_PENDING_PER_USER`). Unggahan baru **tidak pernah ditolak** karena batas ini: setelah baris baru tersimpan, lampiran sementara **tertua** milik user itu yang melebihi 20 dibuang (baris + file). Baris yang sedang dikunci proses Kirim dilewati (`FOR UPDATE SKIP LOCKED`). Alasan: batas lama 10 + `422` bisa mengunci user 24 jam kalau lampiran ditinggal (refresh, tutup tab, batal di ujung). 20 = ruang untuk beberapa tab/form sekaligus (maks 5 file per form); disk per user tetap terbatas ±200 MB. Kalau yang terbuang ternyata masih dipakai di form lain, Kirim form itu ditolak dengan `missing_upload_ids` dan file ditandai gagal (alur langkah 10). (keputusan Claude)
- Nama file asli lebih dari 255 karakter dipotong menjadi 255, ekstensi dipertahankan (`laporan…panjang.pdf`); ekstensi > 20 karakter atau tanpa ekstensi: dipotong biasa. File disimpan dulu baru barisnya; kalau insert gagal, file yang sudah tersimpan dihapus lagi (tidak ada file yatim). (keputusan Claude)
- Rate limit `throttle:60,1` (60 permintaan per menit per user). Lebih dari itu `429`. (keputusan Claude)
- Sukses `201` `{ upload: { id, original_name, size, mime_type } }`.

### `DELETE /api/uploads/{id}`

- Hanya pemilik. Bukan pemilik atau tidak ada → `404` (tidak membocorkan keberadaan). Sukses `204`, baris dan file dihapus.
- Penghapusan (di sini, buang batas, dan command pembersihan) mengunci baris dulu (`lockForUpdate`) dan menghapus file setelah baris terhapus, supaya tidak menghapus file yang sedang disalin proses Kirim. (keputusan Claude)

### Menautkan: `upload_ids[]`

- `POST /api/portal/tickets` (`StoreTicketRequest`): `upload_ids` `nullable|array|max:5`, `upload_ids.*` `integer|distinct`.
- `POST /api/tickets/{ticket}/comments`: `upload_ids` `nullable|array|max:5`, `upload_ids.*` `integer|distinct`; jumlah `files[]` + `upload_ids` maksimal 5 (pesan `Maksimal 5 file per pesan.`).
- Penautan berjalan di dalam transaksi pembuatan tiket/balasan, **setelah** semua guard yang sudah ada (organisasi, kontrak aktif, tiket closed untuk custstaff). Langkah:
  1. Ambil `pending_uploads` dengan `id IN upload_ids AND user_id = user login` dengan `lockForUpdate`.
  2. Jumlah baris tidak sama dengan jumlah id (milik orang lain, sudah dipakai, sudah dibersihkan, atau tidak ada) → `422` `{ message: "Lampiran tidak ditemukan atau sudah kedaluwarsa. Unggah ulang file itu.", errors: { upload_ids: [...] }, missing_upload_ids: [id, ...] }`. `missing_upload_ids` = id yang diminta tapi tidak ditemukan untuk user ini (id milik orang lain diperlakukan sama, jadi tidak membocorkan apa pun), supaya browser tahu file mana yang harus diunggah ulang. (keputusan Claude) Transaksi batal: tiket/balasan tidak dibuat.
  3. Tiap file disalin ke disk `public`, baris `ticket_attachments` dibuat (`uploaded_by` = user, `ticket_comment_id` sesuai), baris `pending_uploads` dihapus.
  4. File sementara dihapus setelah transaksi commit (`DB::afterCommit`). Kalau penyalinan gagal di tengah, file yang sudah tersalin dihapus lagi lalu error dilempar (transaksi batal).
- Kunci baris mencegah satu lampiran tertaut dua kali kalau Kirim terkirim ganda; permintaan kedua mendapat 422.
- Untuk tiket baru, batas 5 lampiran tiket terjaga oleh `max:5` (tiket baru belum punya lampiran).

### Route Next `apps/client/src/app/api/tickets/route.ts`

Meneruskan semua `upload_ids[]` dari form ke `POST portal/tickets`. Jalur lama `attachments[]` dibiarkan (tidak dipakai FE lagi).

### Pembersihan otomatis

- Command `uploads:purge-pending {--hours=24}`: hapus baris `pending_uploads` yang `created_at` lebih tua dari N jam beserta filenya. Mencetak jumlah yang dihapus.
- Dijadwalkan **tiap jam** di `routes/console.php` (`Schedule::command('uploads:purge-pending')->hourly()->withoutOverlapping(60)`). Ini jadwal pertama di aplikasi. `withoutOverlapping`: run berikutnya dilewati kalau yang lama belum selesai; kuncinya disimpan di cache (`CACHE_STORE`, default `database`) dan lepas sendiri setelah 60 menit kalau proses mati di tengah jalan. (keputusan Claude)
- **Butuh cron di cPanel**, lihat bagian Deploy. Tanpa cron ini lampiran yang tidak jadi dikirim tidak pernah dibersihkan oleh jadwal (fitur tetap jalan; disk per user tetap dibatasi buang-batas 20 lampiran, tapi file user yang tidak kembali menumpuk).

## Frontend

### `src/lib/uploads.ts`

- `validateAttachment(file, currentCount): string | null` — aturan browser (pindahan dari `AttachmentPicker`): maks 5 file, 10 MB, ekstensi yang diizinkan. Mengembalikan pesan Indonesia atau `null`.
- `formatSize(bytes)` — `640 KB`, `8,4 MB` (koma desimal, 1 angka di belakang koma untuk MB, minimal 1 KB; 0 byte = `0 KB`).
- `formatRemaining(seconds)` — `12 detik`, `3 menit` (≥ 60 detik dibulatkan ke atas ke menit).
- `estimateRemainingSeconds(loaded, total, elapsedMs)` — dari kecepatan rata-rata file yang sedang berjalan; `null` kalau belum ada data (elapsed < 500 ms atau loaded 0).
- `uploadPendingFile(file, onProgress)` → `{ promise, abort }` memakai `XMLHttpRequest` ke `${API_BASE}/uploads` dengan `Authorization: Bearer` (token dari `getToken`, diekspor dari `api.ts`) dan `withCredentials`. `xhr.upload.onprogress` → `onProgress(loaded, total)` (dipetakan ke ukuran file). Hasil: `PendingUpload`. Error: `UploadError` dengan `kind` `network` | `aborted` | `server` dan `message` (pesan server kalau ada, selain itu `Upload gagal (status N).`).
- `deletePendingUpload(id)` — `DELETE /uploads/{id}` lewat `apiFetch`, error diabaikan (best effort).
- `discardPendingUploads(ids)` — untuk halaman ditinggal: `fetch(DELETE ${API_BASE}/uploads/{id}, { keepalive: true, credentials: 'include', headers: { Authorization: Bearer … } })` per id, error (sinkron maupun async) diabaikan. (keputusan Claude)
- `missingUploadIds(body)` — baca `missing_upload_ids` dari body 422; selain array angka → `[]`. (keputusan Claude)
- `src/lib/api.ts`: `apiUpload` melempar `ApiError` (turunan `Error`, pesan sama seperti dulu) dengan `status` dan `data` (body JSON), supaya halaman balasan bisa membaca `missing_upload_ids`. `apiFetch` tidak berubah. (keputusan Claude)

### `src/hooks/useUploadQueue.ts`

State per file: `{ key, file, status: 'queue' | 'up' | 'done' | 'fail', loaded, startedAt, lastProgressAt, uploadId?, error? }`. `lastProgressAt` dicatat di event progres supaya estimasi sisa waktu tidak memanggil `Date.now()` saat render. Logika antrean ada di mesin biasa (closure) yang dibuat sekali per komponen; React hanya menerima salinan daftar.

- `add(files)` — validasi satu per satu, yang lolos masuk antrean; mengembalikan/menyimpan pesan tolak terakhir (`reject`).
- Pompa: kalau tidak ada yang `up` dan ada yang `queue`, mulai file `queue` pertama.
- `cancel(key)` — `up` → `abort()` lalu buang; `queue`/`fail` → buang; `done` → buang + `deletePendingUpload`.
- `retry(key)` — `fail` → `queue`, `loaded` 0.
- `clear()` — kosongkan tanpa menghapus di server (dipakai setelah Kirim berhasil); juga melepas `hold`.
- `hold(on)` — `true` sebelum Kirim, `false` kalau Kirim gagal. Selama ditahan, halaman ditinggal tidak menghapus lampiran (sedang ditautkan server). (keputusan Claude)
- `markMissing(ids)` — lampiran `done` dengan id itu menjadi `fail` (`uploadId` dibuang, `loaded` 0, pesan `Lampiran sudah kedaluwarsa di server. Klik Coba lagi untuk mengunggah ulang.`); `retry` lalu mengunggah ulang file yang sama. (keputusan Claude)
- Turunan: `uploadIds`, `pending` (jumlah `up` + `queue`), `hasFailed`, `ready` (`pending === 0 && !hasFailed`).
- Error `network`: file berjalan gagal `Koneksi terputus di N%.`, semua `queue` gagal `Belum terunggah karena koneksi terputus.` Error `server`: hanya file itu gagal dengan pesannya. `aborted`: diabaikan (file sudah dibuang).
- Halaman ditinggal — event `pagehide` di `window` (refresh, tutup tab, pindah situs) atau komponen dilepas (unmount, navigasi di dalam app): upload yang berjalan dibatalkan; kalau tidak `hold`, lampiran `done` dihapus di server lewat `discardPendingUploads`. Semua file yang belum gagal lalu ditandai `fail` (yang `done`: pesan kedaluwarsa di atas; yang `up`/`queue`: `Upload terhenti karena halaman ditinggalkan. Klik Coba lagi.`), supaya kalau halaman kembali dari bfcache, daftar tidak menampilkan `Terunggah` palsu dan **Coba lagi** mengunggah ulang. Setelah Kirim berhasil tidak ada yang dihapus (`clear` mengosongkan daftar; tiket baru tetap `hold` sampai pindah halaman). (keputusan Claude)

### `AttachmentPicker`

Props berubah menjadi `{ queue, disabled? }` (hasil `useUploadQueue`). Menampilkan tombol **Lampirkan file…**, petunjuk, pesan tolak, daftar file (alur langkah 3), baris ringkas (langkah 4), dan pesan gagal (langkah 7). Teks Inggris lama di komponen ini (`Choose Files to Attach`, `Remove`, `Attachments (n/5)`) diganti bahasa Indonesia. (keputusan Claude)

### Halaman

- Tiket baru: `upload_ids[]` dikirim ke `/api/tickets` (bukan `attachments[]`). Submit Ticket dan Simpan Draft nonaktif kalau `!queue.ready`; label Submit `Menunggu lampiran…` selama ada yang mengunggah. Alert `attachment_warning` lama tetap ada (tidak terpakai lagi tapi aman). `queue.hold(true)` sebelum `fetch`; gagal → `markMissing(missingUploadIds(body))` lalu `hold(false)`; berhasil → tetap ditahan sampai pindah halaman. (keputusan Claude)
- Balasan: `upload_ids[]` dikirim lewat `apiUpload` ke `/tickets/{id}/comments`. Tombol `Kirim` / `Mengirim…` / `Menunggu lampiran…` (mengganti `Send` / `Sending…`, keputusan Claude). `queue.hold(true)` sebelum kirim; berhasil → `queue.clear()` (sebelum memuat ulang percakapan, supaya gagal muat tidak membuat lampiran terkirim ulang); gagal → `hold(false)` + `markMissing(missingUploadIds(error.data))`. Pesan boleh kosong kalau ada lampiran, seperti sekarang. (keputusan Claude)

## Teks (Indonesia, persis)

- Tombol pilih: `Lampirkan file…`; petunjuk: `Maks 5 file · 10 MB per file · pdf, png, jpg, jpeg, doc, docx, xls, xlsx, txt, zip`.
- Tolak jenis: `{nama} tidak dilampirkan: jenis file .{ext} tidak diizinkan.` (tanpa ekstensi: `jenis file tidak diizinkan.`)
- Tolak ukuran: `{nama} tidak dilampirkan: {ukuran}, maksimal 10 MB per file.`
- Tolak jumlah: `{nama} tidak dilampirkan: maksimal 5 file.`
- Baris: `Mengunggah {p}% · {x} dari {y} · sisa sekitar {waktu}` (belum ada estimasi: `· menghitung sisa waktu…`; sudah 100% menunggu server: `Menyelesaikan…`), `Menunggu giliran · {y}`, `Terunggah · {y}`.
- Gagal: `Koneksi terputus di {p}%.`, `Belum terunggah karena koneksi terputus.`, `Lampiran sudah kedaluwarsa di server. Klik Coba lagi untuk mengunggah ulang.`, `Upload terhenti karena halaman ditinggalkan. Klik Coba lagi.`, atau pesan server.
- Ringkas: `Sisa {n} file · {x} dari {y} · sekitar {waktu} lagi`.
- Belum ada lampiran: `Belum ada lampiran. Upload langsung berjalan begitu file dilampirkan.`
- Gagal ada: `Ada lampiran yang gagal. Klik Coba lagi atau Hapus sebelum mengirim.`
- Tombol: `Batalkan`, `Coba lagi`, `Hapus`, `Menunggu lampiran…`, `Kirim`, `Mengirim…`.
- Server: lihat bagian API.

## Test

- API (PHPUnit, `ApiTestCase`, `Storage::fake`): unggah sementara (sukses, 10 MB+, jenis salah, lebih dari 20 membuang yang tertua milik user itu saja, nama > 255 dipotong dengan ekstensi, insert gagal tidak meninggalkan file, 429 setelah 60 permintaan, guest 401), hapus (pemilik 204, orang lain 404), penautan balasan (sukses + file pindah ke public + baris pending hilang, milik orang lain 422 dengan `missing_upload_ids` dan balasan tidak dibuat, total > 5 ditolak, custstaff + tiket closed tetap 403, custstaff organisasi lain 403, lampiran sementara tidak muncul di daftar lampiran), penautan tiket baru (sukses, id asing 422 dengan `missing_upload_ids` tanpa tiket), command pembersihan (yang tua hilang beserta file, yang baru tetap), jadwal terdaftar tiap jam dengan `withoutOverlapping`.
- WEB (Vitest): `lib/uploads` (validasi, format, estimasi, XHR progres/abort/error dengan XHR palsu, `discardPendingUploads` keepalive + token, `missingUploadIds`), `lib/api` (`ApiError` membawa status + body), `useUploadQueue` (urutan satu per satu, batal, putus koneksi, coba lagi, ready, unmount/pagehide menghapus yang belum dikirim, tidak menghapus setelah `clear` atau selama `hold`, `markMissing` lalu coba lagi), `AttachmentPicker` render dasar, route Next meneruskan `upload_ids[]`.

## Deploy (WAJIB dibaca sebelum rilis)

1. `php artisan migrate` (tabel `pending_uploads`).
2. **Cron scheduler di cPanel — wajib, belum ada di produksi.** Fitur ini membawa jadwal (`Schedule`) pertama di aplikasi. Laravel tidak menjalankan jadwal sendiri; harus ada cron tiap menit (cPanel → Cron Jobs, *Once Per Minute*), di samping cron `queue:work` yang sudah ada:

   ```
   * * * * * cd <app>/kosalla-api && php artisan schedule:run >> /dev/null 2>&1
   ```

   `<app>` = folder aplikasi di server (mis. `~/kosalla_app`); pakai path PHP CLI yang sama dengan cron `queue:work` kalau `php` biasa bukan versi yang benar. **Tanpa cron ini lampiran yang tidak jadi dikirim tidak pernah dibersihkan** (hanya dibatasi 20 per user lewat buang-batas). Cek setelah dipasang: `php artisan schedule:list` menampilkan `uploads:purge-pending` tiap jam, dan setelah satu jam `pending_uploads` tidak berisi baris lebih tua dari ±25 jam.
3. `withoutOverlapping` menyimpan kunci di cache: tabel `cache_locks` harus ada kalau `CACHE_STORE=database` (bawaan migrasi Laravel 12).
4. Pastikan `upload_max_filesize` / `post_max_size` PHP produksi ≥ 10 MB (sudah perlu sejak sebelum fitur ini).
