# G3 tahap 1: Nonaktifkan akun (fitur 17) — desain

Status: mockup G3 ACC (jadwal padat 7 Des). User: "kerjakan dlu gelombang 3, nanti pengujian di akhir". Dikerjakan inline di `feat/gelombang-3` (dari `feat/penugasan`, karena PIC otomatis dan mention ikut terpengaruh).

## Kondisi kode

- `users` tidak punya penanda aktif. `AdminUserController::destroy` hard delete → gagal 500 kalau user pernah membuat tiket (`tickets.created_by` restrictOnDelete).
- Login (`AuthController::login`) hanya cek password. Token Sanctum tanpa kedaluwarsa.

## Perilaku

- Admin Viriya (superadmin) bisa **menonaktifkan** akun dengan **alasan wajib** (teks, maks 500), dan **mengaktifkan lagi**. Riwayat: kapan, oleh siapa, alasan.
- Akun nonaktif:
  - semua token dicabut → langsung keluar dari semua perangkat; permintaan berikutnya dengan token lama ditolak 401;
  - login ditolak 403 "Akun Anda dinonaktifkan. Hubungi admin Viriya." (dicek setelah password benar, supaya tidak membocorkan email terdaftar);
  - tidak dikirimi email apa pun (dicegah global di `User::routeNotificationForMail`) dan tidak dihitung penerima notifikasi;
  - staf: tidak dipilih PIC otomatis, tidak muncul di kandidat Ganti PIC dan mention.
- Penjagaan:
  - tidak bisa menonaktifkan diri sendiri. Yang menonaktifkan selalu superadmin aktif, jadi aturan ini sekaligus menjamin selalu tersisa minimal satu superadmin aktif;
  - staf yang masih memegang tiket aktif → ditolak 422 "Masih memegang N tiket aktif. Alihkan dulu lewat Ketersediaan PIC." (tiket wajib dialihkan dulu).
- **Hapus permanen** hanya untuk akun tanpa jejak tiket (bukan pembuat, bukan PIC, tidak pernah membalas). Kalau ada jejak → 422 "Akun ini punya jejak tiket. Nonaktifkan saja." (bukan 500 lagi).
- Admin Users: badge **Nonaktif**, tombol Nonaktifkan / Aktifkan di panel detail (dialog alasan), keterangan alasan + tanggal.

## Keputusan default (pertanyaan terbuka di mockup)

- Email balasan tiket milik customer yang dinonaktifkan: **tidak dialihkan** ke siapa pun; rekan satu organisasi tetap menerima seperti biasa karena mereka memang sudah penerima.
- Nonaktif **manual saja**, tanpa jadwal.

## Integrasi saat digabung

- Lupa password (fitur 5, `feat/lupa-password`): akun nonaktif tidak dikirimi email reset. Sudah tercegah lewat `routeNotificationForMail`; saat branch digabung, tambahkan test di sana.

## API

- Migrasi `users`: `deactivated_at`, `deactivated_by`, `deactivation_reason`.
- `POST /api/admin/users/{user}/deactivate` `{reason}` · `POST /api/admin/users/{user}/activate`.
- `DELETE /api/admin/users/{user}` → 422 bila ada jejak tiket.
- Middleware `active_user` di grup `auth:sanctum` (lapis kedua selain cabut token).
- `is_active` ikut di payload user Admin.
