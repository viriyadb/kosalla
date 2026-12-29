#!/usr/bin/env bash
# Uji stub kosalla-deploy.sh (docker & curl palsu di PATH; tidak menyentuh server).
# Pemakaian (Linux, butuh bash + flock), dari root repo:
#   bash deploy/server/test-kosalla-deploy.sh deploy/server/kosalla-deploy.sh
# Di Windows lewat Docker:
#   docker run --rm -v "$PWD/deploy/server:/s:ro" debian:bookworm-slim bash /s/test-kosalla-deploy.sh /s/kosalla-deploy.sh
# Ekspresi cek sengaja dikutip tunggal lalu di-eval saat cek dijalankan.
# shellcheck disable=SC2016,SC2034
set -u
SCRIPT="${1:-$(dirname "$0")/kosalla-deploy.sh}"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin"
cat >"$T/bin/docker" <<'S'
#!/bin/sh
echo "docker DOCKER_CONFIG=${DOCKER_CONFIG:-} $*" >>"$CALLS"
case "$1" in
  pull) [ "${PULL_FAIL_ON:-}" != "" ] && case "$*" in *"$PULL_FAIL_ON"*) exit 1;; esac; exit 0;;
  images) echo sha256:aaa; exit 0;;
  rmi) exit 0;;
esac
S
cat >"$T/bin/curl" <<'S'
#!/bin/sh
echo "curl $*" >>"$CALLS"
exit "${CURL_EXIT:-0}"
S
chmod +x "$T/bin/"*
export PATH="$T/bin:$PATH" KOSALLA_LOG_FILE="$T/deploy.log" KOSALLA_LOCK_FILE="$T/lock" KOSALLA_WEBHOOK_FILE="$T/webhook"
pass=0; failc=0
check() { if eval "$2"; then echo "LULUS: $1"; pass=$((pass+1)); else echo "GAGAL: $1"; failc=$((failc+1)); fi; }
reset() { export CALLS="$T/calls.$1"; : >"$CALLS"; unset PULL_FAIL_ON CURL_EXIT; }

# 1. tanpa file webhook
reset 1; rm -f "$T/webhook"
out="$(bash "$SCRIPT" 2>&1)"; rc=$?
check "tanpa webhook -> exit 1" '[ $rc -eq 1 ]'
check "tanpa webhook -> pesan jelas" 'printf "%s" "$out" | grep -q "file webhook .* tidak ada"'
check "tanpa webhook -> tak ada pull/curl" '! grep -qE "pull|curl" "$CALLS"'

# 2. pull gagal (web)
reset 2; echo "https://dokploy.example/api/deploy/compose/TOKEN" >"$T/webhook"
export PULL_FAIL_ON="kosalla/web"
out="$(bash "$SCRIPT" 2>&1)"; rc=$?
check "pull gagal -> exit non-zero" '[ $rc -ne 0 ]'
check "pull gagal -> curl tidak dipanggil" '! grep -q "^curl" "$CALLS"'
check "pull gagal -> backup tidak ditarik" '! grep -q "kosalla/backup" "$CALLS"'

# 3. sukses
reset 3
out="$(bash "$SCRIPT" 2>&1)"; rc=$?
check "sukses -> exit 0" '[ $rc -eq 0 ]'
check "sukses -> 3 pull dengan DOCKER_CONFIG terpisah" '[ "$(grep -c "DOCKER_CONFIG=/root/.docker-kosalla pull --quiet ghcr.io/viriyadb/kosalla/" "$CALLS")" -eq 3 ]'
check "sukses -> curl dipanggil sekali" '[ "$(grep -c "^curl" "$CALLS")" -eq 1 ]'
check "sukses -> curl POST + JSON {} ke URL" 'grep -q "^curl -fsS -X POST -H Content-Type: application/json -d {} .*https://dokploy.example/api/deploy/compose/TOKEN" "$CALLS"'
check "sukses -> URL/token tidak ada di log" '! grep -q TOKEN "$T/deploy.log" && ! printf "%s" "$out" | grep -q TOKEN'
check "sukses -> log bertanggal" 'grep -qE "^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:]{8} .*selesai" "$T/deploy.log"'
check "sukses -> rmi hanya dangling berlabel kosalla" 'grep -q "images --quiet --filter dangling=true --filter label=org.opencontainers.image.source=https://github.com/viriyadb/kosalla" "$CALLS" && ! grep -q prune "$CALLS"'

# 4. webhook gagal
reset 4; export CURL_EXIT=22
bash "$SCRIPT" >/dev/null 2>&1; rc=$?
check "webhook gagal -> exit non-zero" '[ $rc -ne 0 ]'

# 5. kunci dipegang proses lain -> gagal setelah timeout
reset 5
( exec 9>"$T/lock"; flock 9; sleep 3 ) & sleep 0.5
KOSALLA_LOCK_WAIT=1 bash "$SCRIPT" >"$T/out5" 2>&1; rc=$?
check "kunci dipegang -> exit 1 + tak pull" '[ $rc -eq 1 ] && ! grep -q pull "$CALLS" && grep -q "deploy lain" "$T/out5"'
wait

echo "Lulus=$pass Gagal=$failc"
[ $failc -eq 0 ]
