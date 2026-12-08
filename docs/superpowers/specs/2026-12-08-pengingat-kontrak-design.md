# Pengingat kontrak (fitur 20, G3) — desain

Status: mockup G3 ACC (keputusan user v6: email ringkasan Senin 07.00, catatan tindak lanjut, hanya superadmin). Inline di `feat/pengingat-kontrak` dari `origin/main` (berdiri sendiri, hanya Admin).

## Kondisi kode

- Customer sudah dapat popup 90/30 hari di portal. Admin tidak dapat apa-apa.
- `reminder_days_before_end` diisi di form tapi tidak dipakai. `GET admin/contracts/expiring-soon` ada tapi tidak dipakai client. Status tidak pernah berubah sendiri jadi expired.

## Perilaku

- Daftar **"Kontrak perlu ditindaklanjuti"** di halaman Contracts dan angka di dashboard Admin. Hanya **superadmin**.
- Dihitung **per organisasi** memakai kontrak dengan tanggal akhir paling akhir (status `terminated` diabaikan). Kalau kontrak pengganti sudah diinput, organisasinya tidak muncul.
- Kelompok (tanggal WIB):
  - **Sudah habis**: tanggal akhir < hari ini;
  - **30 hari lagi atau kurang**: hari ini ≤ akhir ≤ hari ini + 30;
  - **Masuk masa pengingat**: > 30 hari tapi ≤ `reminder_days_before_end` hari lagi.
- **Catatan tindak lanjut** per kontrak: Sudah dihubungi · Menunggu PO atau dokumen · Customer tidak memperpanjang · Lainnya (+ catatan bebas, wajib untuk Lainnya). Tercatat siapa dan kapan.
- **Email ringkasan** ke semua superadmin tiap **Senin 07.00 WIB**, tidak dikirim kalau daftar kosong (butuh cron `schedule:run`).
- Tombol **Perpanjang** membuka form kontrak baru untuk organisasi itu (mulai = sehari setelah akhir kontrak lama). Kontrak lama tetap tersimpan.

## API

- Kolom `contracts`: `followup_status`, `followup_note`, `followup_at`, `followup_by`.
- `GET /api/admin/contracts/attention` → `{data: [...], counts: {expired, soon, reminder, total}}`.
- `PUT /api/admin/contracts/{contract}/followup` `{status, note?}`.
- Perintah `contracts:remind` (dijadwalkan Senin 07.00 Asia/Jakarta).
