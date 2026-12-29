# Container backup harian Kosalla: pg_dump + arsip storage/app -> cPanel lewat SSH.
# Build context: folder deploy/backup/
FROM postgres:16-alpine

RUN apk add --no-cache openssh-client tzdata

ENV TZ=Asia/Jakarta \
    BACKUP_LOCAL_DIR=/backups \
    BACKUP_STORAGE_DIR=/data/storage \
    BACKUP_LOCAL_KEEP=3 \
    BACKUP_REMOTE_KEEP=14 \
    BACKUP_CRON="0 1 * * *"

COPY backup.sh /usr/local/bin/backup.sh
COPY entrypoint.sh /usr/local/bin/backup-entrypoint.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/backup-entrypoint.sh \
 && mkdir -p /backups

VOLUME ["/backups"]

HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD pgrep crond >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/backup-entrypoint.sh"]
