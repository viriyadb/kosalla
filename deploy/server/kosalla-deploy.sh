#!/usr/bin/env bash
# Deploy Kosalla di server dev (Dokploy). Dipasang di /root/kosalla-deploy.sh (chmod 700).
#
# Dipanggil GitHub Actions lewat SSH dengan kunci "forced command"
# (lihat docs/migrasi/RUNBOOK.md bagian "Deploy otomatis"): perintah yang
# dikirim klien diabaikan, yang jalan selalu skrip ini. Bisa juga dijalankan
# manual sebagai root.
#
# Langkah:
#   1. kunci (flock) agar dua deploy tidak tumpang tindih;
#   2. tarik image api/web/backup :latest dengan login GHCR TERPISAH
#      (DOCKER_CONFIG=/root/.docker-kosalla; login global root dipakai proyek lain);
#   3. picu deploy Dokploy lewat webhook yang URL-nya dibaca dari file
#      (/root/.kosalla-dokploy-webhook, chmod 600, TIDAK disimpan di repo);
#   4. hapus image dangling MILIK KOSALLA saja (bukan prune global).
#
# Path bisa ditimpa lewat env (dipakai untuk uji); default = nilai produksi.
set -eu

KOSALLA_DOCKER_CONFIG="${KOSALLA_DOCKER_CONFIG:-/root/.docker-kosalla}"
WEBHOOK_FILE="${KOSALLA_WEBHOOK_FILE:-/root/.kosalla-dokploy-webhook}"
LOG_FILE="${KOSALLA_LOG_FILE:-/var/log/kosalla-deploy.log}"
LOCK_FILE="${KOSALLA_LOCK_FILE:-/run/kosalla-deploy.lock}"
LOCK_WAIT="${KOSALLA_LOCK_WAIT:-900}"
IMAGE_PREFIX="ghcr.io/viriyadb/kosalla"
IMAGE_SOURCE_LABEL="org.opencontainers.image.source=https://github.com/viriyadb/kosalla"
IMAGES="api web backup"

log() {
  line="$(date '+%Y-%m-%d %H:%M:%S %z') [kosalla-deploy] $*"
  printf '%s\n' "$line"
  printf '%s\n' "$line" >>"$LOG_FILE" 2>/dev/null || true
}

fail() {
  log "GAGAL: $*"
  exit 1
}

# 1. Kunci: tunggu deploy lain selesai (maks LOCK_WAIT detik).
exec 9>"$LOCK_FILE"
if ! flock -w "$LOCK_WAIT" 9; then
  fail "deploy lain masih berjalan lebih dari ${LOCK_WAIT} dtk (kunci $LOCK_FILE)"
fi

log "mulai deploy"

# Cek file webhook lebih dulu agar tidak menarik image sia-sia.
if [ ! -r "$WEBHOOK_FILE" ]; then
  fail "file webhook $WEBHOOK_FILE tidak ada/tidak terbaca. Simpan Webhook URL Dokploy (tab Deployments service Kosalla) ke file itu, chmod 600."
fi
WEBHOOK_URL="$(head -n 1 "$WEBHOOK_FILE" | tr -d '[:space:]')"
if [ -z "$WEBHOOK_URL" ]; then
  fail "file webhook $WEBHOOK_FILE kosong"
fi

# 2. Tarik image.
for i in $IMAGES; do
  log "tarik $IMAGE_PREFIX/$i:latest"
  if ! DOCKER_CONFIG="$KOSALLA_DOCKER_CONFIG" docker pull --quiet "$IMAGE_PREFIX/$i:latest"; then
    fail "docker pull $IMAGE_PREFIX/$i:latest gagal (cek login GHCR di $KOSALLA_DOCKER_CONFIG)"
  fi
done

# 3. Picu Dokploy (URL tidak dicetak ke log karena berisi token).
log "picu deploy Dokploy lewat webhook"
if ! curl -fsS -X POST -H 'Content-Type: application/json' -d '{}' \
  --max-time 30 -o /dev/null "$WEBHOOK_URL"; then
  fail "webhook Dokploy gagal dipanggil"
fi

# 4. Bersihkan image dangling Kosalla dari deploy sebelumnya. Hanya image
#    berlabel repo Kosalla; image yang masih dipakai container ditolak docker
#    (tanpa -f) dan dibiarkan.
dangling="$(docker images --quiet --filter dangling=true --filter "label=$IMAGE_SOURCE_LABEL" 2>/dev/null || true)"
for id in $dangling; do
  if docker rmi "$id" >/dev/null 2>&1; then
    log "hapus image dangling $id"
  fi
done

log "selesai: image ditarik, Dokploy sedang men-deploy (pantau di tab Deployments)"
