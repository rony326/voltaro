#!/usr/bin/env bash
# Spielt eine Sicherung in eine LEERE Datenbank ein. Vorhandenes wird nie überschrieben.
# Aufruf: deploy/restore.sh <Datei.dump>      Ablauf: docs/betrieb.md
set -euo pipefail
[ $# -eq 1 ] && [ -f "$1" ] || { echo "Aufruf: $0 <Datei.dump>" >&2; exit 1; }
directory="$(cd "$(dirname "$1")" && pwd)" name="$(basename "$1")"
cd "$(dirname "$0")/.."
read -r -a pg <<<"${PG_EXEC-docker compose exec -T postgres}"
user="${PGUSER:-voltaro}" database="${PGDATABASE:-voltaro}"
fail() { echo "FEHLER: $1" >&2; exit 1; }
[ -f "$directory/$name.sha256" ] || fail "Die Prüfsummendatei $name.sha256 fehlt."
(cd "$directory" && sha256sum --check --status "$name.sha256") || fail "Prüfsumme stimmt nicht: Die Sicherung ist beschädigt oder verändert."
query() { "${pg[@]}" psql -U "$user" -d "$database" -v ON_ERROR_STOP=1 -tAc "$1" </dev/null; }
tables="$(query "select count(*) from pg_catalog.pg_tables where schemaname = 'public'")"
[ "$tables" = 0 ] || fail "Die Datenbank «$database» ist nicht leer ($tables Tabellen). Es wurde nichts geändert."
"${pg[@]}" pg_restore -U "$user" -d "$database" --no-owner --single-transaction --exit-on-error <"$directory/$name"
# Sicherungen vor Migration 005 kennen die Tabelle nicht; PostgreSQL löst sie schon beim Planen auf, daher getrennt prüfen.
links=0
[ "$(query "select to_regclass('public.share_link') is not null")" = t ] && links="$(query "select count(*) from share_link")"
echo "Wiederhergestellt: $(query "select 'Konten ' || (select count(*) from users) || ', Projekte ' || (select count(*) from project) || ', Dokumente ' || (select count(*) from doc_state) || ', Stände ' || (select count(*) from snapshot) || ', Kommentare ' || (select count(*) from comment) || ', Freigabelinks ' || $links")"
