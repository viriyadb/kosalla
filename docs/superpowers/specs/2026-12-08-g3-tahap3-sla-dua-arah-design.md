# G3 tahap 3: SLA dua arah (fitur 18) — desain

Status: mockup G3 ACC. Keputusan user: balasan "kami cek dulu" memakai **aturan b** (staf bisa menandai balasan "masih kami kerjakan" supaya jam customer belum berjalan). Inline di `feat/gelombang-3`.

## Kondisi kode

- SLA tunggal: `created_at → closed_at` (atau sekarang), target `SLA_TARGET_HOURS` (default 4) di `.env`, 24 jam (`TicketSlaService`, dipakai dashboard Admin + export Excel).

## Model giliran (sama dengan mockup)

Jam tiket dibagi per **giliran**, dihitung dari pesan **publik** (catatan internal tidak menghentikan jam):

- Tiket dibuat = pesan customer pertama → giliran **Viriya** mulai.
- Pesan customer saat giliran customer/dikerjakan → giliran itu selesai, giliran **Viriya** mulai. Saat giliran Viriya, pesan customer tambahan tidak mengubah apa pun.
- Balasan staf saat giliran Viriya (atau saat "dikerjakan" tanpa tanda) → giliran itu selesai; berikutnya giliran **customer**, atau **dikerjakan Viriya** (tidak dinilai) bila balasan ditandai *masih kami kerjakan*.
- Balasan staf saat giliran customer tidak mengubah apa pun.
- Tiket ditutup → giliran berjalan selesai di waktu tutup. Giliran Viriya yang selesai karena ditutup tetap dinilai; giliran customer yang selesai karena ditutup **tidak dinilai** (customer tidak perlu membalas lagi).
- Giliran yang masih berjalan: **lewat target** dihitung terlambat; belum lewat target belum dinilai.

## Pengaturan (Admin)

- SLA Viriya dan SLA customer: angka + satuan **jam/hari**. Default Viriya 4 jam, customer 3 hari (mockup).
- Cara menghitung: **jam kerja** (Senin–Jumat 08.00–17.00 WIB; 1 hari = 9 jam kerja) atau **24 jam**. Default jam kerja.
- Disimpan di tabel `sla_settings` (satu baris), hanya superadmin yang mengubah.

## Penilaian

- Per organisasi, rentang default 30 hari terakhir (giliran yang **selesai** di rentang itu, plus giliran berjalan yang sudah lewat target): jumlah giliran, tepat waktu, persentase, rata-rata lama membalas — terpisah untuk Viriya dan customer.
- Daftar **sedang menunggu dan sudah lewat target** (tiket open): tiket, organisasi, pihak yang ditunggu, sejak kapan, lama.
- Dilihat **superadmin dan CEO** (fitur 15) di halaman portal **Penilaian SLA**; pengaturan di halaman yang sama hanya bisa diubah superadmin.
- Detail tiket (staf): kartu giliran tiket itu.

## Keputusan default (pertanyaan terbuka di mockup)

- Target **sama untuk semua organisasi**.
- Hari libur nasional **tidak** dikecualikan.
- Target baru **berlaku ke belakang** (penilaian dihitung dari pesan setiap kali dibuka, tidak disimpan).
- SLA lama (dibuat → ditutup) **tetap ada** sebagai SLA penyelesaian di dashboard/export; tidak diubah.
- Customer **tidak** melihat angka SLA.

## API

- Migrasi: `sla_settings`; `ticket_comments.sla_hold` (boolean, default false).
- `POST /api/tickets/{ticket}/comments` menerima `sla_hold` (hanya staf, hanya balasan publik).
- `GET/PUT /api/portal/sla/settings` (GET superadmin+CEO, PUT superadmin) · `GET /api/portal/sla/assessment?days=30` · `GET /api/portal/sla/overdue` · `GET /api/portal/tickets/{ticket}/sla` (staf yang boleh melihat tiket).
- `can_see_sla` di `/auth/me`.
