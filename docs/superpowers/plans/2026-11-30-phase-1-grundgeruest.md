# Phase 1: Grundgerüst

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 3, 5–7, 10, 11. **Ausführung:** inline, TDD, ein Commit je Aufgabe.

**Ziel:** Zwei Browser bearbeiten gleichzeitig den Projektbaum (Anlage, Schrank, Seite), auch nach einer Offline-Phase. Rechte gelten serverseitig.

**Globale Vorgaben:** TypeScript strict, Deutsch ohne ß, keine fremden Hosts, Node ≥ 22, Name nur aus `app.config.json`, IDs UUIDv7.

| # | Aufgabe | Dateien | Nachweis |
|---|---|---|---|
| 1 | Monorepo, Werkzeuge, Namenskonfiguration | `package.json`, `app.config.json`, `scripts/` | `npm run check`; Test: Name nicht fest verdrahtet |
| 2 | Modell: `mv.ts`, `order.ts`, `index-doc.ts`, `commands.ts`, `checks.ts` | `packages/shared/src` | Konflikt, Undo mit Vorbedingung, Verwaiste, Duplikate, Zufallstest auf Konvergenz |
| 3 | Projektdatei und Migrationen: `project-file.ts` | `packages/shared/src` | Rundlauf, defekte und zu grosse Dateien, Testmigration |
| 4 | Datenbank, Konten, Sitzungen | `packages/server/src` | Argon2id, Sperre bei Fehlversuchen, CSRF, gleiche Antwort bei unbekanntem Konto |
| 5 | REST: Benutzer, Projekte, Mitglieder, Export/Import | `packages/server/src` | Rollenmatrix |
| 6 | WebSocket: Rechte, Persistenz, Präsenz-Identität, Protokoll, Entzug | `packages/server/src/collab` | roher WS-Client als Leser; Neustart; Entzug trennt; falscher Origin |
| 7 | Client: Anmeldung, Projekte, Baum, Präsenz, Konflikte, Offline | `packages/client/src` | Typen, Build |
| 8 | Playwright: zwei Browser, Offline, Leser, fremde Hosts | `e2e/` | grün |
| 9 | Docker, `.env.example`, Prüfskript, README | `deploy/`, `docker-compose.yml` | Compose hier nicht startbar, YAML- und Skriptprüfung |

**Besonders zu prüfen:** letzter Admin entfernt sich selbst · Server-Absturz vor Verdichtung · Elternteil wird gelöscht, während jemand darunter ergänzt · Rollenentzug bei offener Verbindung · Abmelden löscht lokale Kopien.
