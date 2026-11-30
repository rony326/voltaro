# Phase 8: Härtung

**Goal:** Backup/Restore, Offline-Härtung, Nachweis aller Abnahmekriterien, Doku, Demo-Befehl.

**Spec:** PLAN.md, Abschnitte 6.6, 10, 11, 12.

## Entscheide

- `deploy/backup.sh` und `restore.sh` mit `pg_dump`/`pg_restore` im Postgres-Container; Prüfsumme daneben; Restore nur in eine leere Datenbank. Test gegen echtes PostgreSQL mit den offiziellen Client-Programmen.
- Nicht angenommene Änderungen (freigegeben, Recht entzogen, Ausschluss): lokalen Stand als Projektdatei sichern, lokale Änderungen verwerfen.
- Der Client nennt seine Schema-Version. Zu alte werden mit «Bitte neu laden» abgewiesen (`MIN_CLIENT_SCHEMA`). Vor der ersten brechenden Änderung braucht es zusätzlich getrennte lokale Speichernamen (nicht gebaut, es gibt noch keine).
- Zufallstest mit festen Startwerten für Konvergenz und fixierte Werte.
- Rollenmatrix über alle Routen; eine neue Route ohne Eintrag lässt den Test scheitern.
- `cli demo`: vier Konten und das Beispielprojekt, Passwort über die Standardeingabe.
- Lasttest mit 20 gleichzeitigen Verbindungen (F-02).

## Aufgaben

1. Backup/Restore mit Test.
2. Rollenmatrix.
3. Zufallstest.
4. Offline-Härtung mit Playwright.
5. Demo-Befehl.
6. Lasttest.
7. Benutzer- und Betriebsdoku, Abnahmeprotokoll.
