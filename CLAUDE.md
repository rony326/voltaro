# Voltaro

Browserbasiertes E-CAD mit Live-Zusammenarbeit. Architektur, Datenmodell, Phasen und offene Fragen stehen in `PLAN.md`. Vor jeder Arbeit den betroffenen Abschnitt lesen.

## Arbeitsweise

- Phasenweise gemäss `PLAN.md`, Abschnitt 12. Nach jeder Phase lauffähig, getestet, committet, dann **stoppen** und auf Abnahme warten.
- Keine stillen Annahmen bei Norm-, Lizenz- oder Sicherheitsfragen. Nachfragen und in `PLAN.md`, Abschnitt 13, festhalten.
- Entscheide, die vom Plan abweichen, zuerst im Plan ändern und freigeben lassen.
- Bugfixes: zuerst ein fehlschlagender Test, dann die Korrektur.

## Sprache

- UI-Texte, Doku und Commit-Nachrichten: Deutsch, Schweizer Rechtschreibung, **kein ß**.
- Code-Bezeichner: Englisch. Fachbegriffe mit fester Zuordnung: Anlage = `plant`, Ort/Schrank = `location`, Seite = `page`, Betriebsmittel = `device`, Darstellung = `placement`, Verbindung = `connection`, Potenzial = `potential`, Klemmenleiste = `terminalStrip`, Klemme = `terminal`, Kabel = `cable`, Ader = `core`, Referenz = `reference`, Kennzeichen = `tag`.
- UI-Texte liegen zentral in `packages/shared`, nie verstreut in Komponenten.

## Befehle

```bash
npm ci                  # Abhängigkeiten
npm run dev             # Client, Server und lokales PostgreSQL
npm run build
npm run check           # Typen und Lint
npm test                # Vitest
npm run test:e2e        # Playwright
npm run admin -- <E-Mail> "<Name>"   # Admin in der Entwicklungsdatenbank
npm run demo            # Demo-Konten und Beispielprojekt
npx tsx scripts/load-test.ts <Datei>   # Lasttest, vorher npm run build
npm run rename -- <kennung> "<Name>"  # Projektname überall umstellen
docker compose up -d
```

Playwright in dieser Umgebung (kein Root, Systembibliotheken liegen lokal):

```bash
R=~/.cache/pw-libs/root
export LD_LIBRARY_PATH=$(find $R/usr/lib -type d | tr '\n' ':') FONTCONFIG_FILE=$R/fonts.conf
```

Der Backup-Test braucht PostgreSQL-18-Client-Programme (`PG_BIN` oder `~/.cache/pg-client`), sonst wird er mit Hinweis übersprungen.

Docker ist hier nicht installiert. Nicht behaupten, Compose sei geprüft, wenn es nicht lief.

## Struktur

- `packages/shared`: Modell, Schemas (Zod), Befehle, Netzliste, Auswertung, Szenenmodell. Kein DOM, kein Node.
- `packages/client`: React, SVG-Editor, PWA.
- `packages/server`: Fastify, Hocuspocus, PostgreSQL, PDF.
- `examples/`, `e2e/`, `deploy/`, `docs/`. Symbole: `packages/shared/src/library.ts`, Format in `docs/symbolformat.md`.
- Beispielprojekt neu erzeugen: `npx tsx scripts/make-example.ts`.

Der Produktname kommt ausschliesslich aus `app.config.json`.

## Harte Regeln

**Datenmodell**
- Jede Information hat genau einen Besitzer (Struktur, Schrank **oder** Seite). Abgeleitetes wird berechnet, nie gespeichert.
- Referenzen immer über IDs, nie über Kennzeichen.
- Kennzeichen, Nummern, Namen und Referenzziele sind Mehrwertfelder, nie einfache `Y.Map`-Werte (Last-Write-Wins verliert Daten still).
- Werte mit Modus `manuell` verändert keine Automatik.
- Löschen ist weich. Unaufgelöstes wird angezeigt, nicht bereinigt.
- Koordinaten: ganze Zahlen in 1/100 mm.
- Mehrwertfelder, die erst nach dem Anlegen entstehen, immer flach speichern (`isLazyField`), nie als nachträgliches Y.Array.
- Verweise, Kontaktspiegel und projektweite Prüfungen nur in `shared/src/refs.ts` und `shared/src/refs/`. Die Auswertung ist schrittweise: Was je Seite berechnet wird, gehört in `build`, Projektweites darf nicht über alle Elemente laufen. Leistung messen mit `scripts/make-large.ts`.
- Ändert sich der Aufbau der Seitenauszüge, `EXTRACT_VERSION` erhöhen.
- Schienen: Befehle in `shared/src/rails.ts`. Die Höhe eines Abgriffs (`junctions.railId`) gehört der Schiene, `readPage` setzt sie ein; `pos` liefert nur x. Fortsetzungen werden in `refs.ts` je Schrank und Potenzial abgeleitet, nie gespeichert. Gelöschte Schienen lassen Leitungen und Abgriffe stehen.
- Verweistexte (Seite und Pfad) nie selbst zusammensetzen: `project.pageRef` bzw. `refText` beachten das Projektformat (`13.1` oder `13/1`), vor einen fremden Schrank gehört `qualifiedRef`.
- Klemmenplan nur aus `shared/src/terminal-plan.ts`. Dokumentation, Listen und Legenden nur aus `shared/src/documentation.ts`; Tabellenblätter über `paginateTable`.
- Bilder aus Benutzerdaten nur nach `parseLogo`.
- Die Funktion eines Symbols steckt in seiner Kennung (`keyFunction`); neue Funktionen auch im Seitenauszug berücksichtigen.
- Herstellersymbole bleiben `unverified`, bis eine Anschlussbelegung gegen ein Datenblatt geprüft ist (Loxone: abgelesen, noch nicht gegengeprüft). Ändern sich Anschlüsse eines Symbols, dessen `version` erhöhen. Datenblätter nie ins Repo. Loxone-Seiten weisen automatisierte Abrufe ab; nicht umgehen.
- Neue Objektarten in `shared/src/entities.ts` eintragen. Bildschirm und PDF zeichnen aus `scene.ts`.
- Änderungen nur über Befehle aus `shared`. Undo ist der geprüfte Umkehrbefehl, kein `Y.UndoManager`.
- Schemaänderung = neue Version, Migration und Testdatei der alten Version.
- Vor dem Erhöhen von `MIN_CLIENT_SCHEMA` (brechende Änderung) getrennte Namen für die lokalen Speicher bauen, sonst fliessen alte Offline-Daten ein.
- Neue HTTP-Route in `server/test/matrix.test.ts` eintragen; eine neue Tabelle auch in der Zählung von `deploy/restore.sh` bedenken.

**Sicherheit**
- Rechte serverseitig auf REST **und** WebSocket, Standard ist «verweigert». Jeder neue Endpunkt braucht einen Rollentest.
- Identität in Präsenz und Protokoll setzt der Server.
- Kein rohes SVG oder HTML aus Benutzerdaten rendern. Importe haben Grenzen und werden validiert.
- Keine CDNs, keine Telemetrie, keine fremden Hosts. Keine Geheimnisse im Repo.
- Freigegebene Revisionen haben keinen Änderungspfad.
- Sperren setzt nur der Server (`location_lock`, veröffentlicht im abgeleiteten Dokument). Wer Dokumente serverseitig ändert, prüft die Sperre selbst: `openDirectConnection` umgeht sie.
- Rechenarbeit an ganzen Projektständen gehört in `review-job.ts` (eigener Thread).
- OIDC legt keine Konten an und vergibt keine Rollen. Gruppen vergeben bewusst keine Rollen (PLAN F-17).

**Lizenzen und Normen**
- Nichts aus der IEC-60617-Datenbank kopieren.
- Keine QElectroTech-Symbole ins Repo ohne ausdrückliche Freigabe (PLAN F-05). Die Sammlung darf zum Entwickeln und Prüfen des Importers gelesen werden (Freigabe des Auftraggebers vom 01.12.2026), nur ausserhalb des Repos. Tests im Repo verwenden weiterhin selbst geschriebene `.elmt`-Dateien.
- Keine Herstellerlogos sofern nicht explizit gefordert. Anschlussbelegungen nur aus offiziellen Datenblättern mit Quelle, sonst `ungeprüft`.
- Jedes Symbol hat Quelle, Lizenz und Prüfstatus. Jede neue Abhängigkeit: Lizenz prüfen und in `PLAN.md` ergänzen.

## Commits

Klein und thematisch, Nachricht auf Deutsch im Imperativ. Vor dem Commit: `npm run check && npm test`.
