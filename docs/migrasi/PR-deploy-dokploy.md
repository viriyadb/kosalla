# PR: Migrasi Kosalla ke server dev (Dokploy) + deploy otomatis

`deploy/dokploy` → `main`

## Ringkasan

Kosalla produksi **sudah pindah** dari cPanel (Rapidplex `arzano`) ke server dev
Viriya (187.77.117.15) dan **sudah live sejak 16 Des 2026** lewat Dokploy
(project Kosalla, service Compose Provider **Raw**). Domain tetap
`kosalla.viriyadb.com` dan `api.kosalla.viriyadb.com`; data DB dan file lampiran
sudah dipindah dan angka acuan cocok. cPanel dalam mode down dan tidak dipakai lagi.

PR ini memasukkan semua berkas yang dipakai untuk migrasi tersebut ke `main`, plus
**deploy otomatis**: setiap merge ke `main` membangun image dan men-deploy-nya ke
server dev tanpa langkah manual.

Dasar: SPEC `docs/superpowers/specs/2026-12-16-migrasi-dokploy-design.md`,
langkah operasional `docs/migrasi/RUNBOOK.md`.

## Isi perubahan

**Container & image**
- `kosalla-api/Dockerfile` + `kosalla-api/docker/*` — PHP 8.2 Apache; satu image
  dengan peran `api` / `worker` (antrean email) / `scheduler`.
- `apps/client/Dockerfile` — Next.js (node 22, pnpm workspace); `.dockerignore`.
- `deploy/backup/*` — container backup harian DB + storage ke cPanel lewat SSH (simpan 14).
- `kosalla-api/config/cors.php` — origin CORS dibaca dari env `CORS_ALLOWED_ORIGINS`
  (+ `tests/Unit/CorsConfigTest.php`).

**Compose & env**
- `deploy/dokploy-compose.yml` — compose untuk Dokploy (image GHCR, `pull_policy: never`).
- `docker-compose.yml` (root) — versi build lokal untuk uji di laptop.
- `.env.dokploy.example` — daftar variabel Environment (tanpa rahasia).

**Migrasi data**
- `deploy/restore.sh`, `deploy/check-counts.sql` — restore dump + storage, angka acuan.

**CI/CD**
- `.github/workflows/build-images.yml` — build & push `ghcr.io/viriyadb/kosalla/{api,web,backup}`
  (tag `:latest` + `:<sha 7>`), lalu job **deploy**: SSH ke server dev dengan kunci
  *forced command* → `/root/kosalla-deploy.sh` → cek `https://api.kosalla.viriyadb.com/up`.
  Trigger: push ke `main` + `workflow_dispatch`. Deploy hanya dari `main`.
- `deploy/server/kosalla-deploy.sh` — skrip di server: kunci `flock`, tarik 3 image
  dengan login GHCR terpisah (`DOCKER_CONFIG=/root/.docker-kosalla`), panggil webhook
  Dokploy (URL dari file `/root/.kosalla-dokploy-webhook`, tidak di repo), hapus image
  dangling milik Kosalla saja. Log ke `/var/log/kosalla-deploy.log`.
- `deploy/server/test-kosalla-deploy.sh` — uji stub skrip (docker/curl palsu).
- `.github/workflows/deploy.yml` — deploy cPanel lama, **trigger otomatis dicabut**
  (tinggal `workflow_dispatch`, diberi tanda jangan dijalankan).

**Dokumen**
- `docs/migrasi/RUNBOOK.md` — runbook migrasi, bagian **Deploy otomatis** (pasang
  sekali) dan **Cara rollback ke image sebelumnya**.

## Perubahan perilaku

| Sebelum | Sesudah merge |
|---|---|
| Merge ke `main` → `deploy.yml` build & rsync ke cPanel | Merge ke `main` → build image GHCR → **deploy otomatis ke server dev (Dokploy)** |
| `deploy.yml` jalan otomatis | `deploy.yml` hanya manual (dan tidak boleh dijalankan; cPanel sudah tidak dipakai) |
| Build image jalan di push `deploy/dokploy` | Build image hanya di push `main` (+ manual) |

Selama secret `DEPLOY_SSH_KEY` belum diisi, job deploy **dilewati** (build tetap
jalan) — merge aman walau langkah pasang belum selesai.

## Cara uji

Sudah dijalankan di branch ini:
- `actionlint` (docker `rhysd/actionlint`) untuk `build-images.yml` dan `deploy.yml`: bersih.
- `shellcheck` untuk `deploy/server/*.sh`: bersih.
- Uji stub skrip deploy (15 cek lulus): tanpa file webhook → exit 1 + pesan jelas;
  `docker pull` gagal → exit non-zero dan webhook tidak dipanggil; jalur sukses →
  3 pull dengan `DOCKER_CONFIG` terpisah dan `curl` tepat sekali; token webhook tidak
  tercetak di log; webhook gagal → exit non-zero; kunci dipegang → menunggu lalu gagal.
  ```
  docker run --rm -v "$PWD/deploy/server:/s:ro" debian:bookworm-slim bash /s/test-kosalla-deploy.sh /s/kosalla-deploy.sh
  ```
- `docker compose -f deploy/dokploy-compose.yml --env-file .env.dokploy.example config`
  valid (dengan `APP_KEY`/`DB_PASSWORD` dummy).
- Stack produksi sendiri sudah berjalan di server dev sejak 16 Des 2026 (uji login,
  lampiran lama/baru, email, backup sesuai RUNBOOK bagian 5).

Setelah merge (oleh pemasang): RUNBOOK bagian *Deploy otomatis* langkah d (uji skrip &
kunci di server) lalu *Run workflow* manual di `main`.

## Risiko

- **Kunci SSH root di GitHub Secrets.** Dibatasi `command="/root/kosalla-deploy.sh"`,
  `no-pty`, tanpa forwarding: pemegang kunci hanya bisa memicu deploy, bukan membuka shell.
- **Merge ke `main` langsung ke produksi.** Tidak ada staging; migrasi DB jalan otomatis
  saat container api start (`migrate --force`). Rollback image ada di RUNBOOK, tapi
  tidak membatalkan migrasi DB.
- **Cek `/up` tidak membuktikan versi baru** (Dokploy men-deploy asinkron; versi lama
  juga 200). Job bisa hijau walau deploy Dokploy gagal — tetap pantau tab *Deployments*.
- **IP runner GitHub berubah-ubah**: port SSH server dev harus terbuka dari internet;
  fail2ban/firewall bisa memblokir.
- `deploy.yml` cPanel masih ada (manual); bila tak sengaja dijalankan akan menulis ke
  cPanel yang sudah tidak dipakai (tidak memengaruhi produksi di server dev).

## Checklist setelah merge

- [ ] Workflow **Build images (GHCR)** di `main` hijau (job deploy boleh "dilewati" dulu).
- [ ] Pasang deploy otomatis sesuai RUNBOOK bagian *Deploy otomatis* langkah a–d
      (kunci `kosalla_actions`, baris `authorized_keys` forced command, skrip
      `/root/kosalla-deploy.sh`, file webhook `chmod 600`, uji di server).
- [ ] Isi secrets `DEPLOY_SSH_HOST`, `DEPLOY_SSH_PORT`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY`.
- [ ] Hapus secret lama `DOKPLOY_DEPLOY_WEBHOOK` (bila ada).
- [ ] *Run workflow* manual di `main` → job deploy hijau, deploy baru muncul di Dokploy.
- [ ] Hapus secrets cPanel lama (`SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_PRIVATE_KEY`,
      `DEPLOY_PATH`) setelah cPanel benar-benar dilepas.
- [ ] Pantau backup harian beberapa hari.
