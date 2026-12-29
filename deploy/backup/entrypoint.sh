#!/bin/sh
# Simpan env ke file (crond busybox tidak meneruskan env container ke job),
# pasang jadwal, lalu jalankan crond di foreground.
set -e

ENV_FILE=/etc/kosalla-backup.env
umask 077
: > "$ENV_FILE"
for name in TZ DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD \
            BACKUP_LOCAL_DIR BACKUP_STORAGE_DIR BACKUP_LOCAL_KEEP BACKUP_REMOTE_KEEP \
            BACKUP_SSH_HOST BACKUP_SSH_PORT BACKUP_SSH_USER BACKUP_SSH_KEY_B64 BACKUP_REMOTE_DIR; do
  value=""
  eval "value=\${$name-}"
  # tanda kutip tunggal di-escape agar aman di-source
  escaped=$(printf '%s' "$value" | sed "s/'/'\"'\"'/g")
  printf "export %s='%s'\n" "$name" "$escaped" >> "$ENV_FILE"
done
chmod 600 "$ENV_FILE"

mkdir -p /etc/crontabs
echo "${BACKUP_CRON:-0 1 * * *} /usr/local/bin/backup.sh > /proc/1/fd/1 2>&1" > /etc/crontabs/root

echo "[backup] jadwal: ${BACKUP_CRON:-0 1 * * *} (TZ=${TZ:-UTC}). Sekarang: $(date)"
if [ -z "${BACKUP_SSH_HOST:-}" ] || [ -z "${BACKUP_SSH_KEY_B64:-}" ]; then
  echo "[backup] PERINGATAN: BACKUP_SSH_HOST/BACKUP_SSH_KEY_B64 kosong -> backup hanya disimpan lokal di ${BACKUP_LOCAL_DIR:-/backups}."
fi

exec crond -f -l 8
