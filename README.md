# Voltaro

Elektroplanung im Browser mit Live-Zusammenarbeit. Stand: **Phase 8** (alle geplanten Phasen). Stromlaufplan-Editor mit Live-Zusammenarbeit, Querverweise, Klemmen und Kabel, Dokumentation als PDF, Legenden, Symbolbibliotheken, Prüfung und Freigabe, Offline-Arbeit.

[Benutzerhandbuch](docs/benutzerhandbuch.md) · [Betrieb](docs/betrieb.md) · [authentik](docs/anmeldung-authentik.md) · [Symbolformat](docs/symbolformat.md) Konzept und Phasen: [PLAN.md](PLAN.md).

Proprietär, alle Rechte vorbehalten.

## Entwicklung

Voraussetzung: Node ≥ 22. PostgreSQL wird lokal mitgestartet, Docker ist nicht nötig.

```bash
npm ci
npm run dev                                      # http://localhost:5173
npm run admin -- anna@example.ch "Anna Muster"   # zweites Terminal, fragt nach dem Passwort
npm run check && npm test && npm run test:e2e
```

## Zeichnen

Beispiel: In der Projektliste `examples/beispiel.voltaro` einlesen.

| Taste | Wirkung |
|---|---|
| V, W, T | Auswählen, Verbinden, Text |
| R, X | Drehen, Spiegeln |
| Entf, Pfeile | Löschen, Verschieben um 2,5 mm |
| Strg+C, Strg+V, Strg+A | Kopieren, Einfügen, alles auswählen |
| Strg+Z, Strg+Y | Eigene Änderung rückgängig, wiederholen |
| Mausrad, Leertaste+Ziehen, F | Zoomen, Verschieben, Blatt einpassen |

Verbinden: Anschluss oder Leitung anklicken, optional Zwischenpunkte setzen, Ziel anklicken. Doppelklick oder Eingabetaste endet frei.

## Bezeichnungen und Verweise

- **Nummerierung:** Standard `-{page}{letter}{path}`, unter «Einstellungen» oder je Schrank änderbar. «Neu nummerieren» zeigt zuerst eine Vorschau und lässt von Hand gesetzte Werte unverändert.
- **Abbruchstellen:** Symbol setzen, dann «Ziel suchen», «Ziel anklicken» oder einen Freitext-Verweis eingeben. Ein Klick auf den blauen Verweis springt zum Ziel.
- **Spule und Kontakt:** Beim Kontakt unter «Betriebsmittel» das Schütz oder Relais wählen.
- **Tabellen:** Bearbeiten, Suchen/Ersetzen mit Vorschau, CSV-Export und -Import.

## Klemmen und Kabel

- Ein Klemmensymbol legt eine Klemme in der zuletzt angelegten Leiste des Schranks an. Leiste und Klemme sind in den Eigenschaften wählbar.
- **Anschluss 2 (unten) ist extern, Anschluss 1 intern.** Drehen um 180° tauscht oben und unten.
- «Klemmen» öffnet den Editor mit Klemmenplan: Reihenfolge, Nummern, PE/N, Stockwerke, Brücken, Reserve, PDF.
- «Kabel» verwaltet Kabel und Adern; belegt werden Adern in den Eigenschaften einer Verbindung.

## Dokumentation und Drucken

- **Angaben je Betriebsmittel:** Symbol wählen, «Angaben zum Betriebsmittel» öffnen. Massenweise unter «Legenden», «Tabellen» oder per CSV.
- **Legenden:** Schrank und Legende wählen, Angaben direkt in der Tabelle ergänzen, als PDF oder CSV ausgeben.
- **Projektdaten:** Felder für Deckblatt und Schriftfeld, Logo, Revisionen, Schriftfeldvorlage.
- **Drucken / PDF:** Schränke und Bestandteile wählen. Massstabsgetreu mit «Tatsächliche Grösse» (100 %) drucken; zur Kontrolle das 100-mm-Mass zuschalten.

## Symbole und Bibliotheken

- Eingebaut: Grundbibliothek, KNX (Spannungsversorgung), Loxone, DMX4ALL, Waveshare, Siemens LOGO!, WAGO 750, Netzteile und Zähler (Weidmüller, Pulse, Eastron, Shelly). **Alle Darstellungen und Anschlüsse sind ungeprüft.** Die Anschlüsse von Loxone, DMX4ALL, LOGO!, WAGO, Netzteilen und Zählern sind aus den Datenblättern abgelesen (Quelle am Symbol), aber nicht gegengeprüft.
- **QElectroTech:** Mit `QET_AUTO_IMPORT=true` in `.env` lädt der erste Start die Sammlung von github.com. Von Hand oder aktualisieren:

  ```bash
  docker compose exec server node dist/cli.js import-qet                       # aus dem Netz
  docker compose exec -T server node dist/cli.js import-qet /tmp/elements.tar.gz  # aus einer Datei im Container
  ```

  Fehlerhafte Dateien stehen unter «Bibliotheken → Importbericht». Lizenz CC BY 3.0: Wer die Sammlung ausserhalb von Plänen weitergibt (auch als Bibliotheksexport), nennt die Urheber; der Export enthält die Angaben. Die Nutzung für maschinelles Lernen ist untersagt.
- **Eigene Bibliotheken:** unter «Bibliotheken» anlegen, im Symboleditor zeichnen oder SVG einlesen, als Datei weitergeben.
- **Gerätekasten:** in der Symbolpalette, für beliebige Geräte mit frei benannten Anschlüssen.

## Prüfung und Freigabe

| Rolle | Darf |
|---|---|
| Admin | alles, auch Mitglieder verwalten |
| Bearbeiter | bearbeiten, kommentieren, Versionsstände sichern, einreichen, neue Revision eröffnen, wiederherstellen |
| Prüfer | kommentieren, freigeben, zurückweisen |
| Leser | ansehen und exportieren |

- **Kommentare:** zur Seite oder zum ausgewählten Element, offen oder erledigt. Offline verfasste werden später gesendet.
- **Freigabe** unter «Prüfung»: Ein Bearbeiter reicht einen Schrank mit Revisionsindex und Änderungstext ein, ein Prüfer oder Admin gibt frei. Hat sich der Schrank seit dem Einreichen geändert, ist neu einzureichen.
- Eine freigegebene Revision ist unveränderlich und als Projektdatei und PDF abrufbar. Seiten und Betriebsmittel des Schranks sind gesperrt, bis jemand eine neue Revision eröffnet.
- Potenziale, Kabel, Projektdaten und Verweise aus anderen Schränken bleiben änderbar. «Abweichung prüfen» zeigt, was sich dadurch am freigegebenen Schrank unterscheidet.
- **Versionsstände** sind benannte Sicherungen des ganzen Projekts. Vergleichen zeigt Unterschiede je Objekt und je Seite; Wiederherstellen schreibt den alten Stand als neue Änderung und sichert vorher den aktuellen.
- Kommentare, Versionsstände und Revisionen liegen in der Datenbank und sind **nicht** Teil der exportierten Projektdatei.

## Demo mit lokalen Konten

OIDC ist freiwillig: Bleiben die `OIDC_…`-Zeilen leer, gibt es nur lokale Konten. In `.env`:

```
POSTGRES_PASSWORD=<openssl rand -hex 24>
PUBLIC_ORIGIN=http://localhost:8080
COOKIE_SECURE=false
TRUST_PROXY_HOPS=1
```

```bash
docker compose up -d --build
docker compose exec server node dist/cli.js demo   # fragt nach einem Passwort
```

Das legt vier Konten mit diesem Passwort an (`demo-admin@demo.test`, `demo-bearbeiter@…`, `demo-pruefer@…`, `demo-leser@…`) und das Beispielprojekt mit den passenden Rollen. In der Entwicklung: `npm run demo`. **Nicht für den produktiven Betrieb.**

Für Zugriff von anderen Geräten `BIND_ADDRESS=0.0.0.0` und `PUBLIC_ORIGIN=http://<IP des Rechners>:8080` setzen. **Nur im eigenen, vertrauenswürdigen Netz:** Ohne HTTPS gehen Passwörter unverschlüsselt über die Leitung. Ausserdem fehlt dann der Offline-Start, weil Browser ihn nur mit HTTPS (oder auf `localhost`) erlauben.

## Anmeldung über authentik

Einrichtung: [docs/anmeldung-authentik.md](docs/anmeldung-authentik.md).

## Betrieb

```bash
cp .env.example .env      # anpassen
docker compose up -d --build
docker compose exec server node dist/cli.js create-admin anna@example.ch "Anna Muster"
deploy/backup.sh /sicherer/ordner
```

Installation, Reverse Proxy, Sicherung und Wiederherstellung: [docs/betrieb.md](docs/betrieb.md). `deploy/check-compose.sh` baut alles in einem getrennten Projekt, prüft Health, Anmeldung, WebSocket und Zugriffsschutz und räumt wieder auf.
