#!/bin/sh
# Restore data Kosalla ke stack Docker (dijalankan USER di server dev, sebagai root/sudo).
#
# Pemakaian:
#   sh deploy/restore.sh --db kosalla.dump --storage storage-app.tar.gz [--project NAMA]
#
#   --db       file pg_dump format custom (-Fc)
#   --storage  arsip tar.gz berisi folder "app/" (isi kosalla-api/storage/app)
#   --project  nama project compose (label com.docker.compose.project). Wajib bila
#              di server ada lebih dari satu stack yang punya layanan "db"/"api".
#   --yes      jangan tanya konfirmasi
#
# Langkah: stop worker+scheduler -> pg_restore --clean ke container db -> ekstrak
# storage ke volume (lewat container api) -> restart api, worker, scheduler ->
# tampilkan angka acuan (deploy/check-counts.sql).
set -eu

DB_DUMP=""
STORAGE_TAR=""
PROJECT=""
ASSUME_YES=0
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

while [ $# -gt 0 ]; do
  case "$1" in
    --db) DB_DUMP="$2"; shift 2 ;;
    --storage) STORAGE_TAR="$2"; shift 2 ;;
    --project) PROJECT="$2"; shift 2 ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Argumen tidak dikenal: $1" >&2; exit 2 ;;
  esac
done

die() { echo "GAGAL: $*" >&2; exit 1; }
log() { echo "== $*"; }

[ -n "$DB_DUMP" ] || [ -n "$STORAGE_TAR" ] || die "beri minimal --db atau --storage (lihat --help)."
[ -z "$DB_DUMP" ] || [ -f "$DB_DUMP" ] || die "file dump tidak ada: $DB_DUMP"
[ -z "$STORAGE_TAR" ] || [ -f "$STORAGE_TAR" ] || die "arsip storage tidak ada: $STORAGE_TAR"
command -v docker >/dev/null || die "docker tidak ditemukan."

# Cari container berdasarkan label layanan compose (+ project bila diberikan).
find_container() {
  service="$1"
  if [ -n "$PROJECT" ]; then
    ids=$(docker ps -q --filter "label=com.docker.compose.service=$service" \
                       --filter "label=com.docker.compose.project=$PROJECT")
  else
    ids=$(docker ps -q --filter "label=com.docker.compose.service=$service")
  fi
  n=$(echo "$ids" | grep -c . || true)
  if [ "$n" -eq 0 ]; then
    die "container layanan '$service' tidak ditemukan (sedang jalan?)."
  elif [ "$n" -gt 1 ]; then
    echo "Ada $n container layanan '$service':" >&2
    docker ps --filter "label=com.docker.compose.service=$service" \
      --format '  {{.Names}}  project={{.Label "com.docker.compose.project"}}' >&2
    die "pilih dengan --project <nama project>."
  fi
  echo "$ids"
}

DB_C=$(find_container db)
API_C=$(find_container api)
# worker/scheduler boleh tidak ada (tidak fatal)
WORKER_C=$( (find_container worker) 2>/dev/null || true)
SCHED_C=$( (find_container scheduler) 2>/dev/null || true)

PGUSER_IN=$(docker exec "$DB_C" sh -c 'printf %s "$POSTGRES_USER"')
PGDB_IN=$(docker exec "$DB_C" sh -c 'printf %s "${POSTGRES_DB:-$POSTGRES_USER}"')

echo "Container db       : $(docker inspect -f '{{.Name}}' "$DB_C")  (db=$PGDB_IN user=$PGUSER_IN)"
echo "Container api      : $(docker inspect -f '{{.Name}}' "$API_C")"
[ -n "$DB_DUMP" ] && echo "Dump DB            : $DB_DUMP  -> DATA DB SEKARANG AKAN DIGANTI"
[ -n "$STORAGE_TAR" ] && echo "Arsip storage      : $STORAGE_TAR  -> ditimpa ke storage/app"

if [ "$ASSUME_YES" -ne 1 ]; then
  printf "Lanjutkan? ketik 'ya': "
  read -r jawab
  [ "$jawab" = "ya" ] || die "dibatalkan."
fi

for c in $WORKER_C $SCHED_C; do
  log "stop $(docker inspect -f '{{.Name}}' "$c")"
  docker stop "$c" >/dev/null
done

if [ -n "$DB_DUMP" ]; then
  log "pg_restore ke $PGDB_IN (--clean --if-exists --no-owner --no-acl)"
  # Error kecil (mis. COMMENT ON EXTENSION/SCHEMA dari PG14) tidak menghentikan skrip;
  # cocokkan angka acuan di akhir untuk memastikan data lengkap.
  if docker exec -i "$DB_C" pg_restore -U "$PGUSER_IN" -d "$PGDB_IN" \
       --clean --if-exists --no-owner --no-acl < "$DB_DUMP"; then
    log "pg_restore selesai tanpa error."
  else
    echo "PERINGATAN: pg_restore melaporkan error di atas. Periksa; bila hanya soal" >&2
    echo "COMMENT/EXTENSION/owner biasanya aman. Pastikan angka acuan sama." >&2
  fi
fi

if [ -n "$STORAGE_TAR" ]; then
  log "ekstrak storage ke volume (container api)"
  docker exec -i "$API_C" tar -xzf - -C /var/www/html/storage < "$STORAGE_TAR"
  docker exec "$API_C" chown -R www-data:www-data /var/www/html/storage
  docker exec "$API_C" sh -c 'du -sh /var/www/html/storage/app; find /var/www/html/storage/app -type f | wc -l | xargs echo "jumlah file:"'
fi

log "restart api (migrate --force + cache ulang)"
docker restart "$API_C" >/dev/null
for c in $WORKER_C $SCHED_C; do
  log "start $(docker inspect -f '{{.Name}}' "$c")"
  docker start "$c" >/dev/null
done

if [ -f "$SCRIPT_DIR/check-counts.sql" ]; then
  log "angka acuan (bandingkan dengan cPanel)"
  docker exec -i "$DB_C" psql -U "$PGUSER_IN" -d "$PGDB_IN" < "$SCRIPT_DIR/check-counts.sql"
fi

log "selesai. Cek status: docker ps --filter label=com.docker.compose.service=api"
