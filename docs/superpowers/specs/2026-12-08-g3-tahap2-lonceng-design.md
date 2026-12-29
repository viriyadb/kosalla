# G3 tahap 2: Lonceng notifikasi (fitur 16) — desain

Status: mockup G3 ACC (ACC 25 Nov membalik "inbox in-app belum butuh"). Inline di `feat/gelombang-3`.

## Perilaku (mockup)

- Ikon lonceng di topbar portal dengan **jumlah belum dibaca**. Klik → panel dengan tab **Semua / Belum dibaca (N)** dan tombol **Tandai semua dibaca**. Klik item → ditandai dibaca dan membuka tiketnya.
- **Email tetap jalan** seperti sekarang; lonceng adalah tambahan. Monitoring pengiriman email tidak masuk.
- Lonceng **terarah** (bukan salinan semua email broadcast), supaya tidak bising:

| Kejadian | Penerima lonceng | Judul |
|---|---|---|
| Disebut di catatan internal (fitur 14) | yang disebut | Anda disebut oleh {nama} |
| PIC dipilih otomatis / dari Distribusi PM / setelah lempar divisi | PIC baru | Tiket ditugaskan ke Anda |
| Ganti PIC / alihkan tiket | PIC baru · PIC lama | PIC diganti ke Anda · Tiket dialihkan dari Anda |
| Dilempar ke divisi lain (ditambahkan 2026-12-08 saat uji) | PIC lama (PIC baru lewat "Tiket ditugaskan ke Anda") | Tiket dialihkan dari Anda · dilempar ke {divisi} oleh {nama} · alasan |
| Tiket masuk antrean PM (fitur 12) | PM | Tiket baru menunggu distribusi |
| Tiket menunggu PIC (tak ada yang tersedia) | Team Lead aktif divisi | Tiket menunggu PIC |
| Customer membalas (publik) | PIC tiket (tanpa PIC → Team Lead divisi) | Customer membalas |
| Viriya membalas (publik) | pembuat tiket (customer) | Viriya membalas tiket Anda |
| Tiket ditutup | pembuat tiket, dan PIC kalau bukan dia yang menutup | Tiket ditutup |

- Pelaku tidak pernah menerima lonceng atas tindakannya sendiri. Akun nonaktif (fitur 17) tidak menerima lonceng.
- Customer tidak pernah menerima lonceng tentang catatan internal.

## Keputusan default (pertanyaan terbuka di mockup)

- **Pembaruan:** jumlah belum dibaca diambil ulang tiap 30 detik (seperti dasbor admin) dan saat panel dibuka; bukan real-time (tidak perlu server websocket di cPanel).
- **Lama disimpan:** 90 hari, dihapus otomatis tiap malam (ikut cron `schedule:run` yang memang sudah wajib).

## API

- Tabel bawaan Laravel `notifications` (database channel), satu kelas `BellNotification` (sinkron, bukan antrean, supaya langsung muncul). `data`: `type`, `title`, `message`, `ticket_id`, `ticket_number`.
- `BellService::push(iterable $users, string $type, Ticket $ticket, string $title, string $message, ?User $actor)` — buang pelaku, akun nonaktif, duplikat.
- Pemicu: observer `TicketEvent` (pic_auto, pic_changed, pm_queued, pic_waiting, closed) + `TicketCommentController::store` (balasan publik, mention).
- `GET /api/portal/inbox?filter=unread` → `{data: [...20 terbaru], unread}` · `GET /api/portal/inbox/count` · `POST /api/portal/inbox/{id}/read` · `POST /api/portal/inbox/read-all`. Hanya notifikasi milik sendiri.
- Perintah `inbox:prune` harian (hapus > 90 hari).
