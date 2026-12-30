# Runbook migrasi Kosalla: cPanel → server dev (Dokploy)

Dasar: SPEC `docs/superpowers/specs/2026-12-16-migrasi-dokploy-design.md`, dengan
**keputusan baru (disetujui mentor): tanpa domain sementara** — langsung pindah ke
domain asli dengan downtime singkat.

Semua langkah di bawah **dijalankan oleh Anda** (Claude tidak punya akses server).

| Hal | Nilai |
|---|---|
| cPanel lama | `arzano` 202.155.132.53, SSH `viriyadb@202.155.132.53 -p 64000` |
| Server baru | 187.77.117.15 (Dokploy, linux/amd64) |
| DB cPanel | `viriyadb_kosalla`, user `viriyadb_postgres`, host `localhost` (PG 14) |
| File cPanel | `~/kosalla_app/kosalla-api/storage/app` (±42 MB, 73 file) |
| Domain | web `kosalla.viriyadb.com` + `www.`, api `api.kosalla.viriyadb.com` + `www.api.` |
| Image | `ghcr.io/viriyadb/kosalla/{api,web,backup}:latest` (dibangun GitHub Actions) |
| Angka acuan terakhir | tickets 89, ticket_comments 161, ticket_attachments 46, users 21, organizations 5, jobs 0, failed_jobs 0 |

File di repo:

- `.github/workflows/build-images.yml` — build & push 3 image ke GHCR lalu deploy otomatis lewat SSH (push ke `main`)
- `deploy/server/kosalla-deploy.sh` — skrip deploy di server dev (`/root/kosalla-deploy.sh`); uji stub: `deploy/server/test-kosalla-deploy.sh`
- `deploy/dokploy-compose.yml` — compose untuk Dokploy (Provider **Raw**, memakai image GHCR)
- `.env.dokploy.example` — daftar variabel Environment
- `deploy/restore.sh` — restore dump DB + arsip storage ke stack
- `deploy/check-counts.sql` — angka acuan (wajib sama dengan cPanel)
- `docker-compose.yml` (root) — versi build lokal, untuk uji di laptop saja

Notasi: `$` = laptop (Git Bash/MobaXterm), `cpanel$` = SSH cPanel, `dev$` = SSH server dev (root).

Fakta yang sudah teruji: restore dump PG 14 ke PG lebih baru OK (uji lokal); migrasi
prod = 61 file = `main`; jalur SSH backup server dev → cPanel port 64000 OK.

---

## 0. Persiapan (sebelum hari H, tanpa downtime)

1. **Image siap**: push branch `deploy/dokploy` → tab *Actions* GitHub →
   workflow **Build images (GHCR)** hijau untuk `api`, `web`, `backup`.
   Image ada di *Packages* repo/organisasi `viriyadb`.
2. **Login GHCR di server dev** (sekali), TERPISAH dari login global root
   (login global dipakai Cakrawala; Docker hanya menyimpan satu login per
   registry). Buat PAT GitHub (classic) dengan scope **`read:packages`** saja, lalu:
   ```
   dev$ mkdir -p /root/.docker-kosalla
   dev$ DOCKER_CONFIG=/root/.docker-kosalla docker login ghcr.io -u <username-github>
   # Password: tempel PAT
   ```
   **Tarik image** (diulang setiap ada build baru, SEBELUM klik Deploy di Dokploy;
   compose memakai `pull_policy: never` sehingga Dokploy memakai image lokal):
   ```
   dev$ for i in api web backup; do DOCKER_CONFIG=/root/.docker-kosalla docker pull ghcr.io/viriyadb/kosalla/$i:latest; done
   ```
3. **Dokploy**: *Create Project* `Kosalla` → *Create Service* → **Compose** →
   *Provider*: **Raw** → tempel isi `deploy/dokploy-compose.yml` → Save.
4. **Environment** (tab *Environment*): tempel isi `.env.dokploy.example`, lalu isi:
   - `APP_KEY` = **salin persis** dari `.env` cPanel:
     `cpanel$ grep ^APP_KEY ~/kosalla_app/kosalla-api/.env`
   - `MAIL_PASSWORD` = salin dari `.env` cPanel (`grep ^MAIL_PASSWORD`).
     **Password ini mengandung `$`.** Docker Compose membaca `$xxx` di file env sebagai
     variabel, jadi tulis di Dokploy dengan **petik tunggal**: `MAIL_PASSWORD='isi$password'`
     (di dalam petik tunggal semua karakter literal; jangan pakai petik ganda). Bila
     passwordnya sendiri mengandung petik tunggal, ganti `$` dengan `$$` tanpa petik.
     Cek setelah Deploy tanpa menampilkan isinya — panjangnya harus sama dengan di cPanel:
     ```
     dev$ docker exec $(docker ps -q -f label=com.docker.compose.service=api) sh -c 'printf %s "$MAIL_PASSWORD" | wc -c'
     cpanel$ grep -E '^MAIL_PASSWORD=' ~/kosalla_app/kosalla-api/.env | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]$//" | tr -d '\n' | wc -c
     ```
   - Email: prod memakai `arzano.id.rapidplex.com:587` STARTTLS. Laravel 12 tidak membaca
     `MAIL_ENCRYPTION`; contoh env sudah memakai `MAIL_SCHEME=smtp` + `MAIL_PORT=587`
     (STARTTLS otomatis, setara `MAIL_ENCRYPTION=tls` lama).
   - Samakan juga `APP_LOCALE`, `FILESYSTEM_DISK`, `MAIL_FROM_NAME`, `SLA_TARGET_HOURS`
     dengan `.env` cPanel bila berbeda.
   - `DB_PASSWORD` = password baru yang kuat (mis. `dev$ openssl rand -hex 24`).
     Jangan diubah lagi setelah deploy pertama (volume DB sudah terinisialisasi).
   - Backup (jalur ini sudah dites OK):
     ```
     BACKUP_SSH_HOST=202.155.132.53
     BACKUP_SSH_PORT=64000
     BACKUP_SSH_USER=viriyadb
     BACKUP_REMOTE_DIR=/home/viriyadb/backup-kosalla
     BACKUP_SSH_KEY_B64=<hasil: dev$ base64 -w0 /root/.ssh/kosalla_backup>
     ```
   **Belum klik Deploy** (domain diisi di langkah 3 hari H). Boleh juga Deploy sekarang
   untuk memastikan image bisa ditarik dan container `healthy`; data akan ditimpa saat restore.
5. Salin `deploy/restore.sh` dan `deploy/check-counts.sql` ke server dev:
   ```
   dev$ mkdir -p /root/kosalla-migrasi
   $ scp deploy/restore.sh deploy/check-counts.sql root@187.77.117.15:/root/kosalla-migrasi/
   ```
   dan `deploy/check-counts.sql` ke cPanel `~/kosalla-migrasi/check-counts.sql`
   (`cpanel$ mkdir -p ~/kosalla-migrasi`, unggah lewat MobaXterm).

## Hari H

### 1. cPanel: mode perawatan + dump

```
cpanel$ cd ~/kosalla_app/kosalla-api
cpanel$ php artisan down
cpanel$ export PGPASSWORD="$(grep -E '^DB_PASSWORD=' .env | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]$//")"
cpanel$ mkdir -p ~/kosalla-migrasi && cd ~/kosalla-migrasi
cpanel$ psql -h localhost -U viriyadb_postgres -d viriyadb_kosalla -f check-counts.sql | tee angka-cpanel.txt
cpanel$ pg_dump -Fc -h localhost -U viriyadb_postgres -d viriyadb_kosalla -f kosalla.dump
cpanel$ tar -czf storage-app.tar.gz -C ~/kosalla_app/kosalla-api/storage app
cpanel$ ls -lh kosalla.dump storage-app.tar.gz
cpanel$ unset PGPASSWORD
```

- `jobs` harus 0 (antrean email cPanel sudah habis). Bila belum 0, tunggu cron queue
  memprosesnya, lalu ulangi `check-counts` + `pg_dump`.
- Unduh `kosalla.dump`, `storage-app.tar.gz`, `angka-cpanel.txt` ke laptop lewat
  **MobaXterm** (panel SFTP kiri, folder `~/kosalla-migrasi`).

### 2. DNS

cPanel → *Zone Editor* `viriyadb.com` → ubah **4 record A** ke **187.77.117.15**
(TTL sudah 600): `kosalla`, `www.kosalla`, `api.kosalla`, `www.api.kosalla`.
Jangan sentuh TXT (SPF/DKIM) dan record mail.

### 3. Dokploy: Domains + Deploy

Tab *Domains* layanan Compose → *Add Domain* (HTTPS on, certificate **Let's Encrypt**):

| Service | Host | Port |
|---|---|---|
| `web` | `kosalla.viriyadb.com` | 3000 |
| `web` | `www.kosalla.viriyadb.com` | 3000 |
| `api` | `api.kosalla.viriyadb.com` | 80 |
| `api` | `www.api.kosalla.viriyadb.com` | 80 |

Klik **Deploy**. Pantau *Logs*. Semua container harus `healthy`:
```
dev$ docker ps --format '{{.Names}}\t{{.Status}}' | grep -i kosalla
```
Sertifikat terbit setelah DNS mengarah ke server baru (cek `$ nslookup kosalla.viriyadb.com`).
Bila sertifikat belum terbit, tunggu beberapa menit lalu Deploy ulang.

> Bila domain tidak terbuka padahal container healthy: pastikan layanan tergabung di
> `dokploy-network` (Dokploy menambahkannya saat domain diisi di UI; Deploy ulang).

### 4. Unggah data + restore + cocokkan angka

```
$ scp kosalla.dump storage-app.tar.gz root@187.77.117.15:/root/kosalla-migrasi/
dev$ cd /root/kosalla-migrasi
dev$ sh restore.sh --db kosalla.dump --storage storage-app.tar.gz
```

- Bila diminta `--project`, pakai nama project Kosalla yang tercantum di pesan.
- Skrip: stop worker+scheduler → `pg_restore --clean --if-exists --no-owner --no-acl`
  → ekstrak `app/` ke volume storage → restart api/worker/scheduler → cetak angka acuan.
- Peringatan `pg_restore` soal `COMMENT ON EXTENSION`/`schema public` umumnya aman;
  error lain (tabel/data) **tidak** aman → jalan mundur.
- **Angka harus sama persis** dengan `angka-cpanel.txt`
  (acuan terakhir: 89 / 161 / 46 / 21 / 5 / 0 / 0).
- Cek file: skrip mencetak jumlah file di `storage/app` (acuan ±73 file, ±42 MB).

### 5. Uji

1. `https://api.kosalla.viriyadb.com/up` → "Application up".
2. Login customer, staf, admin di `https://kosalla.viriyadb.com`.
3. Buka tiket lama → **unduh lampiran lama** (bukti file ikut pindah).
4. Buat tiket baru + lampiran (≤10 MB), balas komentar + lampiran.
5. Email notifikasi masuk (dikirim container worker). Bila tidak:
   `dev$ docker logs <container worker>` dan cek tabel `failed_jobs`.
6. Backup manual → file tiba di `/home/viriyadb/backup-kosalla` cPanel:
   ```
   dev$ docker exec $(docker ps -q -f label=com.docker.compose.service=backup) /usr/local/bin/backup.sh
   ```
7. Memori di bawah batas: `dev$ docker stats --no-stream | grep -i kosalla`.

## Jalan mundur (bila gagal sebelum ada data baru di server baru)

1. Kembalikan 4 record A ke **202.155.132.53**.
2. `cpanel$ cd ~/kosalla_app/kosalla-api && php artisan up`
3. Tunggu ≤10 menit, cek situs lama jalan. Stack Dokploy boleh di-stop.

> Bila data baru sudah masuk ke server baru, dump dulu DB server baru sebelum mundur
> (`dev$ docker exec <container db> pg_dump -U kosalla -Fc kosalla > darurat.dump`).

## Sesudah lancar

1. `.github/workflows/deploy.yml` (deploy cPanel) sudah dijadikan `workflow_dispatch`
   saja di PR `deploy/dokploy` (cPanel tidak dipakai sejak 16 Des 2026) — jangan dijalankan.
2. Setelah PR `deploy/dokploy` di-merge senior ke `main`, setiap merge ke `main` =
   build image + deploy otomatis ke server dev. Pasang dulu bagian
   **Deploy otomatis** di bawah (sekali saja).
3. Pantau backup harian 01.00 WIB beberapa hari (maks. 14 per jenis di cPanel).
4. cPanel dibiarkan utuh 1–2 minggu sebagai jalan mundur.

## Deploy otomatis (pasang sekali)

Alur: merge/push ke `main` → workflow **Build images (GHCR)** membangun
`api`/`web`/`backup` (tag `:latest` + `:<sha 7 karakter>`) → job *deploy* SSH ke
server dev dengan kunci khusus → kunci itu dipaksa (*forced command*) menjalankan
`/root/kosalla-deploy.sh` saja → skrip menarik 3 image dengan login GHCR terpisah
(`DOCKER_CONFIG=/root/.docker-kosalla`), membuat backup **hanya bila ada migrasi
database baru** (backup gagal = deploy batal), lalu memanggil webhook Dokploy → skrip
menunggu sampai semua kontainer memakai image baru dan api sehat → Actions mengecek
API dan web dari luar. Job merah = versi baru tidak naik atau tidak sehat.

Kunci ini **tidak bisa membuka shell**: apa pun perintah yang dikirim, server hanya
menjalankan skrip deploy. Selama secret `DEPLOY_SSH_KEY` kosong, job deploy dilewati
(build tetap jalan) — jadi aman di-merge sebelum langkah ini selesai.

Langkah (semua oleh Anda; login GHCR terpisah dari langkah 0.2 harus sudah ada):

a. **Buat kunci khusus Actions** di server dev:
   ```
   dev$ ssh-keygen -t ed25519 -f /root/.ssh/kosalla_actions -N "" -C kosalla-actions
   ```
b. **Daftarkan kunci dengan forced command** (perintah ini membentuk barisnya otomatis):
   ```
   dev$ printf 'command="/root/kosalla-deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty %s\n' "$(cat /root/.ssh/kosalla_actions.pub)" >> /root/.ssh/authorized_keys
   dev$ tail -n 1 /root/.ssh/authorized_keys     # cek: diawali command="/root/kosalla-deploy.sh",...
   ```
   Jalankan **sekali** saja (dua kali = baris ganda; hapus salah satunya bila terjadi).
c. **Pasang skrip + webhook**:
   ```
   $ scp deploy/server/kosalla-deploy.sh root@187.77.117.15:/root/kosalla-deploy.sh
   dev$ chmod 700 /root/kosalla-deploy.sh
   dev$ sed -i 's/\r$//' /root/kosalla-deploy.sh          # jaga-jaga bila tersalin CRLF dari Windows
   ```
   Ambil **Webhook URL** di Dokploy: project Kosalla → service Compose
   (`kosalla-app-jjgied`) → tab *Deployments* → *Webhook URL* (salin). Simpan tanpa
   masuk riwayat shell (tempel URL, Enter, lalu Ctrl+D):
   ```
   dev$ cat > /root/.kosalla-dokploy-webhook
   dev$ chmod 600 /root/.kosalla-dokploy-webhook
   ```
   URL ini berisi token — **jangan** dimasukkan ke repo atau secret GitHub.
d. **Uji di server**:
   ```
   dev$ /root/kosalla-deploy.sh
   ```
   Harus mencetak `tarik ...` 3 kali, `picu deploy Dokploy lewat webhook`, lalu
   `selesai: versi baru jalan dan sehat`; tab *Deployments* Dokploy menampilkan deploy baru. Log:
   `/var/log/kosalla-deploy.log`. Lalu **uji kuncinya**:
   ```
   dev$ ssh -i /root/.ssh/kosalla_actions -p <port-ssh> -o StrictHostKeyChecking=accept-new root@127.0.0.1
   ```
   Harus langsung menjalankan skrip (output sama seperti di atas) lalu putus — **bukan**
   membuka shell. Bila malah dapat prompt shell, baris di `authorized_keys` salah.
e. **Secrets GitHub**: repo → *Settings* → *Secrets and variables* → *Actions* →
   *New repository secret*:

   | Secret | Isi |
   |---|---|
   | `DEPLOY_SSH_HOST` | `187.77.117.15` |
   | `DEPLOY_SSH_PORT` | port SSH server dev (kosong = 22) |
   | `DEPLOY_SSH_USER` | `root` |
   | `DEPLOY_SSH_KEY` | isi **utuh** `/root/.ssh/kosalla_actions` (kunci privat, dari `-----BEGIN` s.d. `-----END ...-----`): `dev$ cat /root/.ssh/kosalla_actions` |

   Setelah disalin, file kunci privat di server boleh dihapus
   (`dev$ rm /root/.ssh/kosalla_actions`); yang wajib tetap ada hanya baris di
   `authorized_keys`.
f. Hapus secret lama **`DOKPLOY_DEPLOY_WEBHOOK`** bila ada (tidak dipakai lagi).

Uji ujung-ke-ujung: tab *Actions* → **Build images (GHCR)** → *Run workflow* (branch
`main`) → job *Deploy ke server dev* hijau dan cek `/up` berhasil.

Catatan:
- Bila server memakai fail2ban/firewall untuk SSH, IP runner GitHub berubah-ubah;
  pastikan port SSH terbuka dari internet (autentikasi hanya kunci).
- Dua deploy beruntun tidak tumpang tindih: workflow memakai antrean (*concurrency*)
  dan skrip memakai kunci `/run/kosalla-deploy.lock`.
- Skrip di server **tidak** ikut diperbarui oleh deploy. Bila `deploy/server/kosalla-deploy.sh`
  berubah, salin ulang ke `/root/kosalla-deploy.sh` (langkah c).
- Tidak ada jalan mundur otomatis, karena migrasi database tidak ikut mundur.
- Skrip hanya menghapus image *dangling* berlabel repo Kosalla; tidak ada
  `docker image prune` global (server dipakai proyek lain).

## Cara rollback ke image sebelumnya

Setiap build juga diberi tag sha pendek (7 karakter commit, lihat tab *Actions* atau
`git log --oneline main`). Untuk kembali ke build `<sha>`:

```
dev$ for i in api web backup; do
       DOCKER_CONFIG=/root/.docker-kosalla docker pull ghcr.io/viriyadb/kosalla/$i:<sha> &&
       docker tag ghcr.io/viriyadb/kosalla/$i:<sha> ghcr.io/viriyadb/kosalla/$i:latest
     done
```

Lalu Dokploy → service Kosalla → klik **Deploy** (JANGAN jalankan
`/root/kosalla-deploy.sh`, karena skrip menarik ulang `:latest` terbaru dari GHCR).

- Rollback ini sementara: merge berikutnya ke `main` akan men-deploy `:latest` baru.
  Untuk menetapkan, *revert* commit bermasalah di `main` (lewat PR).
- Rollback image **tidak** membatalkan migrasi database. Bila build bermasalah membawa
  migrasi, periksa dulu kecocokan skema sebelum rollback.

## Lampiran: perintah berguna (server dev)

```
docker ps --filter label=com.docker.compose.service=api       # cari container
docker logs -f --tail 100 <container>                         # log
docker exec -it <container api> php artisan about             # artisan
docker exec <container backup> /usr/local/bin/backup.sh       # backup manual
docker exec -i <container db> psql -U kosalla -d kosalla < check-counts.sql
tail -n 50 /var/log/kosalla-deploy.log                        # riwayat deploy otomatis
```
