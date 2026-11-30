#!/usr/bin/env bash
# Sichert die ganze Datenbank: Projekte, Konten, Bibliotheken, Kommentare, Versionsstände und Revisionen.
# Aufruf: deploy/backup.sh [Zielordner]      (Standard: backups/ im Projektordner)
# Die Sicherung enthält Passwort-Prüfwerte und Projektdaten: geschützt aufbewahren.
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "${1:-$root/backups}"
target="$(cd "${1:-$root/backups}" && pwd)"
cd "$root"
# PG_EXEC leer: pg_dump direkt auf diesem Rechner, mit den üblichen PG-Variablen.
read -r -a pg <<<"${PG_EXEC-docker compose exec -T postgres}"
user="${PGUSER:-voltaro}" database="${PGDATABASE:-voltaro}"
name="voltaro-$(date +%Y%m%d-%H%M%S).dump"
[ ! -e "$target/$name" ] || { echo "FEHLER: $target/$name gibt es schon." >&2; exit 1; }
part="$target/$name.teil"
trap 'rm -f "$part"' EXIT
"${pg[@]}" pg_dump -U "$user" -d "$database" --format=custom --no-owner >"$part"
"${pg[@]}" pg_restore --list <"$part" >/dev/null || { echo "FEHLER: Die Sicherung ist nicht lesbar." >&2; exit 1; }
mv "$part" "$target/$name"
(cd "$target" && sha256sum "$name" >"$name.sha256")
echo "$target/$name"
