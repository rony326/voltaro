#!/usr/bin/env bash
# Prüft den Compose-Aufbau in einem eigenen Projekt und räumt danach auf. Bestehende Daten bleiben unberührt.
set -euo pipefail
cd "$(dirname "$0")/.."
export POSTGRES_PASSWORD="pruefung$RANDOM$RANDOM" APP_PORT="${APP_PORT:-18080}" COOKIE_SECURE=false BIND_ADDRESS=127.0.0.1
export PUBLIC_ORIGIN="http://localhost:$APP_PORT" QET_AUTO_IMPORT=false OIDC_ISSUER= OIDC_CLIENT_ID= OIDC_CLIENT_SECRET=
dc() { docker compose -p voltaro-pruefung "$@"; }
trap 'dc down -v --remove-orphans >/dev/null 2>&1 || true' EXIT
fail() { echo "FEHLER: $1"; dc logs --tail 40; exit 1; }
dc up -d --build --wait || fail "Start oder Healthcheck"
base="$PUBLIC_ORIGIN"
curl -fsS "$base/api/health" | grep -q '"ok":true' || fail "Health über nginx"
echo "ok: Dienste gesund"
curl -fsSI "$base/" | grep -qi "content-security-policy: default-src 'self'" || fail "CSP fehlt"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/projects")" = 401 ] || fail "API ohne Anmeldung"
echo "ok: Header und Zugriffsschutz"
echo "pruefung-passwort-lang" | dc exec -T server node dist/cli.js create-admin pruefung@example.ch Pruefung >/dev/null || fail "create-admin"
jar="$(mktemp)"
curl -fsS -c "$jar" -H "Origin: $base" -H 'content-type: application/json' -d '{"email":"pruefung@example.ch","password":"pruefung-passwort-lang"}' "$base/api/login" >/dev/null || fail "Anmeldung"
ws() { curl -s -o /dev/null -m 3 -w '%{http_code}' --http1.1 -b "$jar" -H "Origin: $1" -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$base/ws" || true; }
[ "$(ws "$base")" = 101 ] || fail "WebSocket über nginx"
[ "$(ws https://fremd.example)" = 403 ] || fail "fremde Herkunft am WebSocket"
rm -f "$jar"
echo "ok: Anmeldung und WebSocket"
[ "$(dc exec -T server id -u)" != 0 ] || fail "Server läuft als root"
echo "ok: ohne Root"
echo "demo-passwort-lang" | dc exec -T server node dist/cli.js demo >/dev/null || fail "Demo-Befehl"
echo "ok: Demo-Umgebung"
saved="$(mktemp -d)"
export PG_EXEC="docker compose -p voltaro-pruefung exec -T postgres"
dump="$(deploy/backup.sh "$saved")" || fail "Sicherung"
dc exec -T postgres createdb -U voltaro ruecktest || fail "Testdatenbank"
PGDATABASE=ruecktest deploy/restore.sh "$dump" || fail "Wiederherstellung"
rm -rf "$saved"
echo "ok: Sicherung und Wiederherstellung"
dc restart server >/dev/null && dc up -d --wait >/dev/null || fail "Neustart"
curl -fsS "$base/api/health" >/dev/null || fail "Health nach Neustart"
echo "ALLES IN ORDNUNG"
