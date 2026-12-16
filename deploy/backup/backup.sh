#!/bin/sh
# Backup Kosalla: pg_dump (-Fc) + arsip storage/app, kirim ke cPanel lewat SSH.
# Jalankan manual:  docker compose exec backup /usr/local/bin/backup.sh
#
# Env (dari compose / Dokploy):
#   DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD
#   BACKUP_SSH_HOST BACKUP_SSH_PORT BACKUP_SSH_USER BACKUP_SSH_KEY_B64 BACKUP_REMOTE_DIR
#   BACKUP_LOCAL_DIR (default /backups)  BACKUP_STORAGE_DIR (default /data/storage)
#   BACKUP_LOCAL_KEEP (default 3)        BACKUP_REMOTE_KEEP (default 14)
set -eu
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# Saat dijalankan oleh crond, env container tidak terbawa -> muat dari file.
[ -f /etc/kosalla-backup.env ] && . /etc/kosalla-backup.env

LOCAL_DIR="${BACKUP_LOCAL_DIR:-/backups}"
STORAGE_DIR="${BACKUP_STORAGE_DIR:-/data/storage}"
LOCAL_KEEP="${BACKUP_LOCAL_KEEP:-3}"
REMOTE_KEEP="${BACKUP_REMOTE_KEEP:-14}"
DB_HOST="${DB_HOST:-db}"
DB_PORT="${DB_PORT:-5432}"
DB_DATABASE="${DB_DATABASE:-kosalla}"
DB_USERNAME="${DB_USERNAME:-kosalla}"

log() { echo "[backup $(date '+%Y-%m-%d %H:%M:%S')] $*"; }

STAMP="$(date +%Y%m%d-%H%M%S)"
DB_FILE="kosalla-db-${STAMP}.dump"
ST_FILE="kosalla-storage-${STAMP}.tar.gz"

mkdir -p "$LOCAL_DIR"
cd "$LOCAL_DIR"

# ---------- 1) dump database ----------
log "pg_dump ${DB_DATABASE}@${DB_HOST}:${DB_PORT} -> ${DB_FILE}"
if ! PGPASSWORD="${DB_PASSWORD:-}" pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USERNAME" \
      -d "$DB_DATABASE" -Fc --no-owner --no-acl -f "${DB_FILE}.part"; then
  rm -f "${DB_FILE}.part"
  log "GAGAL: pg_dump error."
  exit 1
fi
mv "${DB_FILE}.part" "$DB_FILE"

# ---------- 2) arsip storage/app ----------
if [ -d "${STORAGE_DIR}/app" ]; then
  log "arsip ${STORAGE_DIR}/app -> ${ST_FILE}"
  if ! tar -czf "${ST_FILE}.part" -C "$STORAGE_DIR" app; then
    rm -f "${ST_FILE}.part"
    log "GAGAL: tar storage/app error."
    exit 1
  fi
  mv "${ST_FILE}.part" "$ST_FILE"
else
  log "PERINGATAN: ${STORAGE_DIR}/app tidak ada, arsip storage dilewati."
  ST_FILE=""
fi

log "ukuran: $(du -h "$DB_FILE" | cut -f1) db${ST_FILE:+, $(du -h "$ST_FILE" | cut -f1) storage}"

# ---------- 3) rotasi lokal (sisakan N terbaru per jenis) ----------
prune_local() {
  pattern="$1"
  # shellcheck disable=SC2012
  ls -1t $pattern 2>/dev/null | tail -n +"$((LOCAL_KEEP + 1))" | while read -r f; do
    rm -f "$f" && log "hapus lokal lama: $f"
  done
}
prune_local 'kosalla-db-*.dump'
prune_local 'kosalla-storage-*.tar.gz'

# ---------- 4) kirim ke cPanel ----------
if [ -z "${BACKUP_SSH_HOST:-}" ] || [ -z "${BACKUP_SSH_USER:-}" ] || [ -z "${BACKUP_SSH_KEY_B64:-}" ] || [ -z "${BACKUP_REMOTE_DIR:-}" ]; then
  log "PERINGATAN: BACKUP_SSH_HOST/USER/KEY_B64/REMOTE_DIR belum lengkap -> backup hanya lokal di ${LOCAL_DIR}."
  exit 0
fi

SSH_DIR=/root/.ssh
KEY_FILE="${SSH_DIR}/id_backup"
KNOWN_HOSTS="${LOCAL_DIR}/.known_hosts"   # di volume supaya bertahan saat container dibuat ulang
mkdir -p "$SSH_DIR" && chmod 700 "$SSH_DIR"
( umask 077; printf '%s' "$BACKUP_SSH_KEY_B64" | base64 -d > "$KEY_FILE" ) || {
  log "GAGAL: BACKUP_SSH_KEY_B64 bukan base64 yang valid."
  exit 1
}
chmod 600 "$KEY_FILE"
touch "$KNOWN_HOSTS"

PORT="${BACKUP_SSH_PORT:-22}"
SSH_OPTS="-i $KEY_FILE -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=$KNOWN_HOSTS"
TARGET="${BACKUP_SSH_USER}@${BACKUP_SSH_HOST}"
REMOTE_DIR="$BACKUP_REMOTE_DIR"

# shellcheck disable=SC2086
if ! ssh $SSH_OPTS -p "$PORT" "$TARGET" "mkdir -p '$REMOTE_DIR' && chmod 700 '$REMOTE_DIR'"; then
  log "GAGAL: tidak bisa SSH ke ${TARGET}:${PORT}. Backup lokal tetap ada di ${LOCAL_DIR}."
  exit 1
fi

# shellcheck disable=SC2086
if ! scp $SSH_OPTS -P "$PORT" "$DB_FILE" ${ST_FILE:+"$ST_FILE"} "${TARGET}:${REMOTE_DIR}/"; then
  log "GAGAL: scp ke ${TARGET}:${REMOTE_DIR} error. Backup lokal tetap ada di ${LOCAL_DIR}."
  exit 1
fi
log "terkirim ke ${TARGET}:${REMOTE_DIR}/"

# ---------- 5) rotasi di cPanel (sisakan N terbaru per jenis) ----------
# shellcheck disable=SC2086
ssh $SSH_OPTS -p "$PORT" "$TARGET" "cd '$REMOTE_DIR' && \
  ls -1t kosalla-db-*.dump 2>/dev/null | tail -n +$((REMOTE_KEEP + 1)) | xargs -r rm -f -- ; \
  ls -1t kosalla-storage-*.tar.gz 2>/dev/null | tail -n +$((REMOTE_KEEP + 1)) | xargs -r rm -f -- ; \
  echo \"isi folder backup: \$(ls -1 | wc -l) file\"" \
  || log "PERINGATAN: rotasi file lama di cPanel gagal (backup baru sudah terkirim)."

log "selesai."
