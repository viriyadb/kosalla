# Catatan internal (fitur 13a, fase 2) — desain

Status: fitur 13 "Catatan internal + mention" ACC 13 Nov 2026. Bagian ini (13a) hanya catatan internal; @mention (13b) menyusul karena butuh lonceng dan Tiket Saya. User 2026-12-02: "gasskan aja yg kecil kecil" — dikerjakan langsung dari keputusan mockup yang sudah ACC.

## Kenapa

Backend sudah mendukung catatan internal (`ticket_comments.is_internal`): hanya staf yang bisa membuatnya, custstaff tidak menerima di daftar balasan maupun email. Tapi form balasan di halaman tiket tidak pernah mengirim `is_internal`, jadi semua tulisan staf selalu jadi balasan ke customer. Staf tidak punya tempat mencatat hal yang tidak boleh dilihat customer.

## Yang dibuat (keputusan mockup ACC)

- Di halaman detail tiket, **staf** (superadmin/viriyastaff) melihat dua tab di kartu percakapan: **Percakapan dengan customer** dan **Catatan internal (N)**.
- Tab menentukan isi daftar dan arti tombol kirim: di tab Catatan internal, yang dikirim selalu catatan internal (`is_internal=1`). Di tab Percakapan, balasan biasa.
- Tab Catatan internal memakai warna kuning/amber (sama dengan label "Internal" yang sudah ada) dan keterangan: *"Hanya terlihat oleh staf Viriya. Customer tidak melihat dan tidak menerima email catatan ini."*
- **Customer** tidak melihat tab; tampilannya sama seperti sekarang.
- Backend tidak diubah. Perilaku yang sudah ada diberi test supaya tidak rusak: staf bisa membuat catatan internal, custstaff yang mengirim `is_internal=1` tetap jadi balasan biasa, daftar balasan untuk custstaff tidak memuat catatan internal, email catatan internal hanya ke staf.

## Bukan tujuan

- @mention, lonceng, Tiket Saya (13b).
- Mengubah email (fitur 17).

## Kondisi kode (dicek 2026-12-02)

- `TicketCommentController::store` menerima `is_internal` (boolean) dan hanya memakainya untuk staf; `index` memfilter `is_internal=false` untuk custstaff; email internal hanya ke master_role 1/2.
- FE `apps/client/src/app/portal/tickets/[id]/page.tsx`: `FormData` hanya berisi `body` dan `files[]` (sekitar baris 464). Kartu "Conversation" menampilkan semua balasan bercampur, dengan label "Internal". Helper `isInternal(me)` ada.
- Nilai boolean lewat multipart dikirim sebagai `"1"`/`"0"` (aturan `boolean` Laravel tidak menerima string `"true"`).

## Diserahkan ke builder

- Bentuk komponen tab dan helper pemilah balasan di `src/lib`.
