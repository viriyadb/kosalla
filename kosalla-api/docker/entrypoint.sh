#!/bin/sh
# Entrypoint Kosalla API. Peran dipilih lewat argumen pertama atau env ROLE:
#   api        -> tunggu DB, migrate --force, cache, storage:link, jalankan Apache
#   worker     -> queue:work database --queue=default,ai (ubah lewat WORKER_QUEUES)
#   scheduler  -> schedule:work
# Argumen lain diteruskan apa adanya (mis. "php artisan tinker").
set -e

cd /var/www/html

ROLE="${1:-${ROLE:-api}}"
case "$ROLE" in
  api|worker|scheduler) [ "$#" -gt 0 ] && shift ;;
  *) exec "$@" ;;
esac

log() { echo "[entrypoint:$ROLE] $*"; }

# Volume storage bisa kosong (baru) atau hasil restore: pastikan struktur & izin.
prepare_storage() {
  mkdir -p storage/app/public storage/app/private \
           storage/framework/cache/data storage/framework/sessions \
           storage/framework/views storage/logs bootstrap/cache
  chown -R www-data:www-data storage bootstrap/cache
}

wait_for_db() {
  tries=0
  max="${DB_WAIT_TRIES:-60}"
  until php -r '
    $dsn = sprintf("pgsql:host=%s;port=%s;dbname=%s",
      getenv("DB_HOST") ?: "db", getenv("DB_PORT") ?: "5432", getenv("DB_DATABASE") ?: "kosalla");
    try { new PDO($dsn, getenv("DB_USERNAME"), getenv("DB_PASSWORD"), [PDO::ATTR_TIMEOUT => 3]); exit(0); }
    catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . PHP_EOL); exit(1); }
  ' >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge "$max" ]; then
      log "database belum siap setelah $max percobaan, berhenti."
      exit 1
    fi
    log "menunggu database ($tries/$max)..."
    sleep 2
  done
  log "database siap."
}

# Jalankan artisan sebagai www-data supaya file cache/log milik www-data.
artisan() {
  su -s /bin/sh www-data -c "php artisan $*"
}

prepare_storage
wait_for_db

# Cache konfigurasi per container (bootstrap/cache tidak dibagi antar container).
artisan config:cache
artisan route:cache
artisan view:cache

case "$ROLE" in
  api)
    artisan migrate --force
    artisan storage:link || log "storage:link dilewati (sudah ada)."
    log "menjalankan Apache."
    exec apache2-foreground
    ;;
  worker)
    log "menjalankan queue worker."
    # Antrean `ai` (dokumen AI, rekap topik) harus disebut: tanpa --queue worker hanya
    # mengambil `default`, sehingga dokumen macet "Diproses" dan rekap topik tidak jalan.
    # `default` didahulukan supaya email tidak menunggu di belakang pekerjaan AI yang baru
    # masuk. Batas waktu panjang diatur di job-nya sendiri (ProcessAiDocument::$timeout).
    # Untuk worker AI terpisah: jalankan service kedua dengan WORKER_QUEUES=ai dan
    # WORKER_QUEUES=default di service ini.
    exec su -s /bin/sh www-data -c "exec php artisan queue:work database --queue=${WORKER_QUEUES:-default,ai} --sleep=3 --tries=3 --max-time=3600"
    ;;
  scheduler)
    log "menjalankan scheduler."
    exec su -s /bin/sh www-data -c "exec php artisan schedule:work"
    ;;
esac
