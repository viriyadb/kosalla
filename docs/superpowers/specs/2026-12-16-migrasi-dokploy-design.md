# Migrasi Kosalla: cPanel → server dev Viriya (Dokploy)

Tanggal: 16 Desember 2026 · Branch: `deploy/dokploy` (dari `origin/main` 54da985)

## Tujuan

Memindahkan seluruh Kosalla produksi (web, API, antrean email, penjadwal, database, file lampiran) dari cPanel Rapidplex (`arzano`, 202.155.132.53) ke server dev Viriya (`187.77.117.15`, Dokploy), **apa adanya** (versi `main`), tanpa kehilangan data. Fase 2 dan G4 dirilis belakangan di server baru.

## Bukan tujuan

- Tidak merilis fitur baru (fase 2, G4, UI baru).
- Tidak memindahkan DNS atau email: DNS tetap di cPanel, email tetap lewat SMTP `mail.arzano.id.rapidplex.com:465` akun `support@viriyadb.com`.
- Tidak mematikan cPanel. cPanel dibiarkan utuh 1–2 minggu sebagai jalan mundur.

## Keputusan (dari user)

| Hal | Keputusan |
|---|---|
| Platform | Dokploy, layanan jenis Compose, sumber GitHub `viriyadb/kosalla`, deploy otomatis saat push |
| Branch | `deploy/dokploy` selama gladi; dipindah ke `main` setelah PR di-merge senior |
| Backup | Harian ke folder privat akun cPanel lewat SSH (port 64000), simpan 14 hari |
| Jadwal | Hari ini (16 Des): siapkan → gladi di domain sementara → pindah setelah gladi lulus |
| DNS | TTL record sudah 600 detik; pindah = ganti 4 record A (`kosalla`, `www.kosalla`, `api.kosalla`, `www.api.kosalla`) ke 187.77.117.15. TXT (SPF/DKIM) tidak disentuh |

## Rancangan

### Layanan Docker (satu `docker-compose.yml` di root repo)

| Layanan | Image | Tugas | Batas memori |
|---|---|---|---|
| `db` | `pgvector/pgvector:pg16` | PostgreSQL 16 (pgvector siap untuk G4), volume `kosalla_pgdata`, **tanpa port ke luar** | 512 MB |
| `api` | build `kosalla-api/Dockerfile` (PHP 8.2 + Apache) | Laravel; saat start: `migrate --force`, cache config/route/view, `storage:link` | 512 MB |
| `worker` | image sama dengan `api` | `queue:work database` (pengganti cron tiap menit di cPanel) | 256 MB |
| `scheduler` | image sama dengan `api` | `schedule:work` (pengganti cron `schedule:run`) | 256 MB |
| `web` | build `apps/client/Dockerfile` (Node 22, pnpm) | Next.js `next start` port 3000 | 768 MB |
| `backup` | build `deploy/backup/Dockerfile` (postgres:16-alpine + ssh) | Tiap malam 01.00 WIB: `pg_dump` + arsip `storage/app`, kirim ke cPanel, hapus yang lebih dari 14 hari | 256 MB |

- Folder `kosalla-api/storage` jadi volume bersama `kosalla_storage` (api, worker, scheduler, backup).
- Domain dan HTTPS diatur di tab Domains Dokploy (Traefik + Let's Encrypt): web → port 3000, api → port 80.
- Nilai rahasia (APP_KEY, password DB, MAIL, reCAPTCHA, kunci SSH backup) hanya diisi user di tab Environment Dokploy; tidak masuk repo dan tidak lewat Claude.

### Perubahan kode aplikasi (minimal)

- `config/cors.php`: daftar origin dibaca dari `CORS_ALLOWED_ORIGINS` (dipisah koma); bila kosong, tetap daftar sekarang. Diperlukan untuk gladi di `baru.kosalla.viriyadb.com`.
- `NEXT_PUBLIC_API_URL` dan `NEXT_PUBLIC_API_BASE_URL` di-bake saat build web (build arg), jadi ganti domain = ganti env lalu Deploy ulang.

### Data

- Database: `pg_dump -Fc` dari PG 14 di cPanel → `pg_restore` ke PG 16 di container `db`.
- File: arsip `kosalla-api/storage/app` di cPanel → ekstrak ke volume `kosalla_storage`.
- Perpindahan lewat laptop user (DB ±20 MB, file ±42 MB).
- Angka acuan wajib sama (cek ulang di cPanel pada hari H): tickets, ticket_comments, ticket_attachments, users, organizations, jobs, failed_jobs.

## Alur

1. **Persiapan** (Claude): Dockerfile, compose, skrip backup, perubahan CORS, runbook; uji build lokal. Push branch `deploy/dokploy` (izin user).
2. **Setup** (user): Dokploy hubung GitHub, Project + Compose, Environment, Domains sementara `baru.kosalla.viriyadb.com` / `api-baru.kosalla.viriyadb.com`, record A sementara di cPanel, Deploy.
3. **Gladi** (user, dipandu): restore salinan data → cocokkan angka → login customer/staf/admin, buka tiket + unduh lampiran → kirim email uji → jalankan backup manual dan uji restore-nya.
4. **Pindah**: cPanel `php artisan down` → dump + arsip terakhir → restore → cocokkan angka → ganti domain Dokploy ke domain asli + env URL → Deploy → ganti 4 record A → uji → `deploy.yml` dimatikan (trigger hanya manual).
5. **Jalan mundur** (bila gagal sebelum data baru masuk): kembalikan 4 record A ke 202.155.132.53, `php artisan up` di cPanel.

## Kriteria lulus

- Angka acuan sama persis dengan cPanel.
- Login, buka tiket, buat tiket + lampiran, balas, unduh lampiran berhasil di domain baru.
- Email notifikasi terkirim dari server baru.
- Backup pertama tiba di cPanel dan bisa di-restore.
- Semua container `healthy`, memori di bawah batas.

## Risiko

- Data produksi di server dev bersama puluhan proyek, swap 0 → batas memori wajib, DB tidak dibuka ke luar.
- Jalur SSH server dev → cPanel port 64000 belum dites; bila diblokir, backup ditahan dan tempat lain dipilih sebelum pindah.
- Saat DNS berpindah (maks. 10 menit), sebagian pengguna masih ke cPanel; cPanel dalam mode perawatan supaya tidak ada data baru di sana.

## Diserahkan ke pelaksana (keputusan Claude)

- PHP 8.2 + Apache (bukan FPM/Nginx) agar satu proses per container dan konfigurasi sederhana.
- Web memakai `next start` dengan `node_modules` lengkap (bukan output standalone) agar tidak mengubah `next.config.mjs`.
- Backup jam 01.00 WIB; 3 salinan terakhir juga disimpan lokal di volume backup.
