# Voltaro – Umsetzungsplan

Stand: 30.11.2026 · Status: **freigegeben am 30.11.2026**, mit grösserer Auslegung (F-02). Daraus folgt die Aufteilung je Schrank in Abschnitt 5.

Kennzeichnung in diesem Dokument:

- **[Vorgabe]** stammt aus dem Auftrag.
- **[Vorschlag]** ist ein technischer Entscheid, der mit der Freigabe des Plans gilt.
- **[F-nn]** ist eine offene Frage aus [Abschnitt 13](#13-offene-fragen). Norm-, Lizenz- und Sicherheitsfragen werden nicht still entschieden.

---

## 1. Zusammenfassung

Voltaro ist ein browserbasiertes E-CAD für Stromlaufpläne, Klemmenpläne und Anlagendokumentation. Mehrere Personen bearbeiten gleichzeitig, auch nach einer Offline-Phase. Eine Anlage umfasst mehrere Schaltschränke, die sich gegenseitig referenzieren und trotzdem einzeln vollständig dokumentierbar sind.

Die tragenden Entscheide:

| Thema | Entscheid | Abschnitt |
|---|---|---|
| Zeichenfläche | SVG mit React, Pan/Zoom während der Geste per CSS-Transform | 4 |
| Dokumentaufteilung | Strukturdokument, ein Dokument je Schrank, ein Dokument je Seite | 5 |
| Abgeleitete Daten | Querverweise, Klemmenplan und Prüfungen werden berechnet, nie doppelt gespeichert | 5.3 |
| Konflikte | Mehrwertfelder für Kennzeichen, Klemmen und Referenzen | 6.1 |
| Undo/Redo | Eigene Umkehrbefehle statt `Y.UndoManager` | 6.2 |
| Kommentare, Freigaben, Protokoll | PostgreSQL über REST, nicht im CRDT | 6.4 |
| PDF | Direkt aus dem Szenenmodell mit pdfkit, ohne Browser im Server | 8 |
| Freigegebene Revision | Unveränderlicher Schnappschuss mit Prüfsumme | 6.5 |

---

## 2. Geprüft mit Prototypen

Die Werte stammen aus Wegwerf-Prototypen, die nicht ins Repo kommen. Umgebung: 4 Kerne, 7 GB RAM, Node 22.23, Chromium headless mit Software-Rendering (ohne GPU). Es sind Einzelmessungen. Sie reichen für Architekturentscheide, ersetzen aber keine Leistungstests im Produkt.

### 2.1 SVG-Leistung

Je Symbol rund 10 SVG-Knoten inklusive 3 Texten, dazu Verbindungen. Pro Wert 60 Schritte.

| Messung | 500 Symbole (4981 Knoten) | 1000 Symbole (9961 Knoten) |
|---|---|---|
| Erstaufbau bis erstes Bild | 129 ms | 242 ms |
| 1 Symbol ziehen, React memoisiert: JS / Bildzeit (Median) | 1,7 / 16,7 ms | 2,7 / 16,7 ms |
| 50 Symbole ziehen: JS / Bildzeit | 2,7 / 16,7 ms | 4,1 / 16,7 ms |
| 1 Symbol ziehen, **ohne** Memoisierung: JS | 7,5 ms | 15,8 ms |
| Pan durch Ändern von `viewBox`: Bildzeit | **33,3 ms** | **66,7 ms** |
| Pan per CSS-Transform: Bildzeit | 16,7 ms | 16,7 ms |
| Zoom per CSS-Transform: Bildzeit | 16,7 ms | 16,7 ms |

Folgerung: SVG reicht für 500 Symbole bei 60 Bildern pro Sekunde, sofern Elemente memoisiert sind und Pan/Zoom nicht bei jedem Schritt die `viewBox` ändert.

### 2.2 Yjs-Dokumentgrössen

Synthetisch: 120 Seiten zu 300 Elementen, je Seite 600 Verschiebungen.

| Variante | Grösse | Laden |
|---|---|---|
| Alles in einem Dokument | 8,5 MB | 801 ms |
| Ein Seitendokument | 67 KB | 43 ms |
| Projektdokument mit 6000 Betriebsmitteln und 15 000 Verbindungen | 2,9 MB | 294 ms |

Nachmessung für die grössere Auslegung (F-02: 50 Schränke, 2000 Seiten, 30 000 Betriebsmittel, 40 000 Klemmen, Kennzeichen als Mehrwertfelder, Median aus 5 Ladevorgängen):

| Variante | Grösse | Laden |
|---|---|---|
| Alles Projektweite in einem Dokument | 10,8 MB | 1018 ms |
| Nur Struktur (2000 Seiten) | 0,44 MB | 32 ms |
| Durchschnittlicher Schrank (600 Betriebsmittel, 800 Klemmen) | 0,19 MB | 11 ms |
| Grosser Schrank (3000 Betriebsmittel, 4000 Klemmen) | 1,0 MB | 75 ms |

### 2.3 Hocuspocus 4.9 (Rechte, mehrere Dokumente, Wiederverbindung)

- Eine Verbindung mit `readOnly` sieht Änderungen, ihre Schreibversuche werden serverseitig verworfen. Im Quelltext betrifft das Sync-Schritt 2 und Updates.
- Ein abgelehntes Token erhält keine Daten.
- Mehrere Dokumente laufen über einen WebSocket.
- Offline- und Online-Änderungen wurden nach der Wiederverbindung in beide Richtungen zusammengeführt.
- Awareness (Präsenz) ist davon getrennt und braucht eine eigene Prüfung über `beforeHandleAwareness`, sonst könnte jemand eine fremde Identität vorgeben.

### 2.4 Konflikt- und Undo-Verhalten in Yjs

| Test | Ergebnis |
|---|---|
| Zwei setzen gleichzeitig dasselbe Feld in einer `Y.Map` | Ein Wert gewinnt, der andere ist **still verloren** |
| Dasselbe mit Mehrwertfeld | Beide Werte bleiben, beide Seiten konvergieren, Auflösung funktioniert |
| `Y.UndoManager` auf `Y.Map` nach fremder Änderung | Fremder Wert bleibt erhalten |
| `Y.UndoManager` auf Mehrwertfeld nach fremder Änderung | Alter Wert taucht wieder auf, **Scheinkonflikt** |

Normale Map-Felder erfüllen damit die Vorgabe «nicht still überschreiben» nicht, und der Standard-UndoManager passt nicht zu Mehrwertfeldern. Beides ist in Abschnitt 6 berücksichtigt.

### 2.5 PDF-Wege

30 Seiten A3 zu 500 Symbolen, Text, Lesezeichen, ein interner Link je Seite.

| | pdfkit 0.21 | Chromium `page.pdf` (getaggt) |
|---|---|---|
| Dauer | 1,1 s | 9,7 s (inkl. Browserstart) |
| Dateigrösse | 160 KB | 10,5 MB |
| Seitenmass (Soll 420 × 297 mm) | 420,00 × 297,00 | 420,20 × 297,01 |
| Text durchsuchbar, interne Links, Lesezeichen | ja | ja |

---

## 3. Architektur

```
Browser (PWA)                               Server (Node)                  PostgreSQL
┌───────────────────────────┐   HTTPS   ┌──────────────────────────┐    ┌──────────────┐
│ React-UI, SVG-Editor      │◄─────────►│ REST (Fastify)           │◄──►│ Konten, Rechte│
│ Yjs-Dokumente             │ WebSocket │ Hocuspocus               │    │ Yjs-Zustände  │
│ IndexedDB (lokale Kopie)  │◄─────────►│ Auswertung, Prüfungen    │    │ Kommentare    │
│ Auswertung (gleicher Code)│           │ PDF-Worker (pdfkit)      │    │ Protokoll     │
└───────────────────────────┘           └──────────────────────────┘    │ Revisionen    │
              └────────── packages/shared ─────────┘                    │ Dateien (Blob)│
                 Modell, Validierung, Netzliste,                        └──────────────┘
                 Auswertung, Szenenmodell
```

### 3.1 Repo-Struktur

```
voltaro/
  package.json            npm workspaces
  app.config.json         Produktname, Paketpräfix, Anzeigename (zentral)
  packages/
    shared/               Modell, Schemas, Migrationen, Befehle, Netzliste,
                          Auswertung, Nummerierung, Szenenmodell, Texte
    client/               React, Vite, PWA
    server/               Fastify, Hocuspocus, Persistenz, PDF
  examples/               Beispielprojekt
  e2e/                    Playwright
  deploy/                 Dockerfiles, Compose, Backup/Restore
  docs/
```

`shared` hat keine Abhängigkeit zu DOM oder Node und läuft daher unverändert in Browser und Server.

**Projektname:** `app.config.json` ist die einzige Quelle für Anzeigename, Titel, Dateiendung, Cookie- und Datenbanknamen. Ein Skript `npm run rename` schreibt Paket- und Containernamen um, die technisch nicht zur Laufzeit lesbar sind. Ein Test sucht nach fest verdrahteten Vorkommen.

### 3.2 Eingesetzte Pakete [Vorschlag]

| Zweck | Paket | Lizenz |
|---|---|---|
| UI | React 19, Vite 8 | MIT |
| CRDT | Yjs 13.6 (Version 14 ist Vorabversion, wird nicht genutzt) | MIT |
| Sync-Server | Hocuspocus 4.9 | MIT |
| HTTP | Fastify 5 | MIT |
| Datenbank | PostgreSQL 18, `pg`, Kysely (typisiertes SQL, eigene Migrationen) | PostgreSQL-Lizenz, MIT |
| Validierung | Zod 4 | MIT |
| Passwörter | `@node-rs/argon2` (Argon2id) | MIT |
| OIDC | `openid-client` 6 | MIT |
| PDF | pdfkit | MIT |
| ZIP | fflate | MIT |
| QR-Code (Freigabelink im PDF) | qrcode-generator 2.0.4 (Fehlerkorrektur M) | MIT |
| PWA | eigener Service Worker, y-indexeddb | MIT |
| Schrift | Liberation Sans, Lizenztext in `packages/shared/fonts` | SIL OFL 1.1 |
| Tests PDF | pdfjs-dist (nur Entwicklung) | Apache-2.0 |
| Modell | uuid, fractional-indexing | MIT, CC0-1.0 |
| XML-Import | fast-xml-parser (Entitäten abgeschaltet) | MIT |
| Tests | Vitest 5, Playwright 1.65 | MIT, Apache-2.0 |

- TypeScript 6.0 `strict`. Version 7 wird von typescript-eslint noch nicht unterstützt (`<6.1.0`).
- vite-plugin-pwa wurde verworfen: Bei der Installation erschienen vier mässige Sicherheitsmeldungen, nach dem Entfernen keine mehr. Der eigene Service Worker hat rund 25 Zeilen.
- npm workspaces, weil npm vorhanden ist und pnpm keinen nötigen Vorteil bringt.
- Versionen werden über das Lockfile fixiert. `y-indexeddb` hat seit 2023 keine Veröffentlichung mehr. Das Paket ist klein und kann bei Bedarf durch eigenen Code ersetzt werden.
- Schriften, Icons und Service Worker werden lokal ausgeliefert. Ein Playwright-Test bricht ab, sobald eine Anfrage einen fremden Host trifft.

---

## 4. Zeichenfläche

### 4.1 Varianten

| | SVG (React) | Canvas 2D | WebGL |
|---|---|---|---|
| Vektor bis ins PDF | direkt gleiches Modell | eigener Pfad | eigener Pfad |
| Treffererkennung, Textauswahl, Barrierefreiheit | vom Browser | selbst bauen | selbst bauen |
| Tests mit Playwright | Elemente adressierbar | nur Pixel | nur Pixel |
| 500 Symbole | 60 Bilder/s (gemessen) | unkritisch | unkritisch |
| Grenze | ab etwa 2000 Symbolen spürbar (Ziehen 30 Bilder/s) | höher | höher |

**Entscheid [Vorschlag]: SVG.** Es erfüllt die Vorgabe mit messbarer Reserve. Sollte eine Seite deutlich über 1000 Symbole wachsen, blenden wir Elemente ausserhalb des sichtbaren Bereichs aus.

### 4.2 Regeln für die Umsetzung

- Jedes Element ist eine memoisierte Komponente und abonniert nur die eigenen Daten.
- Pan und Zoom laufen während der Geste über CSS-Transform. Erst am Ende wird die `viewBox` gesetzt.
- Während des Ziehens liegt die Vorschau nur lokal vor. Ins Dokument geschrieben wird beim Loslassen. Die Zwischenposition geht als Präsenz an die anderen.
- Koordinaten sind ganze Zahlen in 1/100 mm. Damit gibt es keine Rundungsdrift zwischen Bildschirm, Sync und PDF.
- **Leistungsbudget im Test:** 500 Symbole, Ziehen JS-Median ≤ 8 ms, Erstaufbau ≤ 500 ms in der CI.

### 4.3 Szenenmodell

`shared` übersetzt eine Seite in eine Liste einfacher Formen (Linie, Pfad, Kreis, Text, Bild, Verweisfläche) in Millimetern. Der Client zeichnet daraus SVG, der Server daraus PDF. Bildschirm und PDF haben somit eine Quelle. Textbreiten kommen in beiden Fällen aus denselben mitgelieferten Schriftmetriken [F-09].

---

## 5. Dokumentaufteilung und Konsistenz

### 5.1 Varianten

| | A: ein Dokument | B: Projektdokument + Seiten | C: Struktur + Schrank + Seiten |
|---|---|---|---|
| Projektweiter Teil bei F-02-Grösse | über 10,8 MB | 10,8 MB, 1 s | 0,44 MB, 32 ms |
| Transaktion über Seiten | atomar | nicht atomar | nicht atomar |
| Präsenz je Seite | gemischt | natürlich | natürlich |
| Sperre je Schrankdoku am WebSocket | nein | nur Seiten | Seiten **und** Betriebsmittel |

**Entscheid: C.** B war der ursprüngliche Vorschlag, trägt aber die grössere Auslegung nicht. Schrankübergreifende Verweise funktionieren über IDs und das abgeleitete Dokument. Den Preis (keine Atomarität über Dokumentgrenzen) fangen die Regeln in 5.4 ab.

### 5.2 Wem gehört welche Information

Jede Information steht an genau **einer** Stelle.

| Dokument | Inhalt |
|---|---|
| `p/{projekt}/index` | Anlagen, Orte/Schränke, Seitenliste und Reihenfolge, Potenziale, Kabel (da schrankübergreifend), Nummerierungsschemas, Projektfelder, verwendete Symbole (eingefrorene Kopien) |
| `p/{projekt}/loc/{ort}` | Betriebsmittel samt Kennzeichen und Artikeldaten, Klemmenleisten, Klemmen, Referenzen mit Quelle in diesem Schrank |
| `p/{projekt}/page/{seite}` | Darstellungen, Verbindungen mit Geometrie, Endpunkten und Aderdaten, Abbruchstellen, Texte, Formen |
| `p/{projekt}/derived/{ort}` | Seitenauszüge, nur vom Server geschrieben |
| `lib/{bibliothek}` | Symbole, Makros, Vorlagen |
| PostgreSQL (kein CRDT) | Projektname, Konten, Rollen, Kommentare, Freigaben, Revisionen, Änderungsprotokoll, Dateien |

Wechselt ein Betriebsmittel den Schrank, zieht der Datensatz unter gleicher ID um. Der alte Eintrag bleibt als weich gelöscht mit `movedTo` stehen. Das Projekt friert verwendete Symbole ein, Aktualisieren ist ein bewusster Schritt mit Vorschau.

### 5.3 Abgeleitete Daten

Kontaktspiegel, Verweistexte (Seite.Pfad), Klemmenplan, Belegung, Stückliste, Inhaltsverzeichnis und Prüfungen sind reine Funktionen über Projekt- und Seitendokumente.

- Jede Seite ergibt einen kompakten **Seitenauszug** (Darstellungen mit Pfad, Verbindungsenden, Abbruchstellen).
- Der Server berechnet die Auszüge und veröffentlicht sie in einem Dokument, das für alle Clients schreibgeschützt ist (`p/{projekt}/derived/{ort}`). So kennt ein Client die Verweise, ohne alle Seiten geöffnet zu haben.
- Der Client berechnet für seine geladenen Seiten denselben Auszug selbst und überlagert den Serverstand. Offline stimmen Verweise damit für alle lokal vorhandenen Seiten.
- Offline-Verfügbarkeit: Beim Öffnen eines Projekts werden Projektdokument und zuletzt genutzte Seiten gespeichert. «Projekt offline verfügbar machen» lädt alle Seiten.

Umbenennen eines Schranks oder BMK ändert nur ein Feld in einem Dokument. Alle Verweise lösen über die ID auf und sind sofort aktuell.

### 5.4 Konsistenz über Dokumentgrenzen

1. Referenzen zeigen immer auf stabile IDs (UUIDv7), nie auf Kennzeichen.
2. Befehle über mehrere Dokumente sind wiederholbar und schreiben in fester Folge: Struktur, Schrank, Seite.
3. Löschen ist weich (`deletedAt`, `deletedBy`). Zeigt eine Seite auf ein gelöschtes Betriebsmittel, erscheint ein Prüfhinweis mit «Wiederherstellen» oder «Entfernen». Nichts verschwindet still.
4. Verwaiste Einträge (Betriebsmittel ohne Darstellung, Darstellung ohne Betriebsmittel) sind erlaubte Zustände mit Prüfhinweis.
5. Verschieben eines Elements auf eine andere Seite behält die ID. Trifft die Kopie vor der Löschung ein, zeigt die Prüfung «doppelt vorhanden», bis beide Teile da sind.
6. Endgültig entfernt wird nur durch eine bewusste Aufräumaktion, nachdem ein Versionsstand gesichert ist.

### 5.5 Validierung auf dem Server

Yjs-Updates sind binär und lassen sich vor dem Anwenden nur aufwendig inhaltlich prüfen. Daher zweistufig:

- **Zugriff, vor dem Anwenden:** Projektrolle, Dokumentname, Sperre, Grösse und Rate.
- **Inhalt, nach dem Anwenden:** Zod-Schemas prüfen geänderte Teile. Ungültiges wird nicht gerendert und nicht exportiert, sondern als Fehler gemeldet und protokolliert. Das Schema akzeptiert unbekannte Felder und bewahrt sie.

---

## 6. Zusammenarbeit

### 6.1 Konfliktbehandlung

Drei Arten werden unterschieden:

| Art | Beispiel | Verhalten |
|---|---|---|
| Gleiches Feld gleichzeitig | Zwei benennen dasselbe Schütz um | Mehrwertfeld: beide Werte bleiben, Marke im Plan, Auswahl im Konfliktfenster |
| Gleicher Wert an zwei Objekten | Zwei vergeben `-K5` | Beide bleiben, Prüfung meldet Duplikat, Übersteuern nur mit Begründung |
| Gleiche Ressource | Zwei belegen Klemme `-X1:4` | Beide Verbindungen bleiben, Belegung über Kapazität wird gemeldet |

Mehrwertfelder gelten für Kennzeichen, Klemmennummern, Anschlussbezeichnungen, Ader- und Potenzialnamen, Kabelbezeichnungen, Seitennummern und Referenzziele. Jeder Eintrag trägt Wert, Benutzer, Zeit, Modus (`auto`, `manuell`) und optional die Begründung. Bis zur Auflösung zeigen alle Clients deterministisch denselben Wert mit Konfliktmarke. Für Lage und Drehung genügt «letzter gewinnt».

Die Benutzerangabe im Dokument dient nur der Anzeige. Verbindlich ist das serverseitige Protokoll (6.4).

### 6.2 Undo/Redo je Benutzer

Jede Bearbeitung ist ein Befehl mit Vorher- und Nachher-Werten. Undo schreibt den Vorher-Wert nur zurück, **wenn das Feld noch den eigenen Nachher-Wert enthält**. Andernfalls bleibt die fremde Änderung stehen, und die UI meldet «teilweise rückgängig gemacht».

Das löst den gemessenen Scheinkonflikt (2.4) und ergibt einen einzigen Stapel über Projekt- und Seitendokumente. Der Stapel gilt für die laufende Sitzung. Löschen lässt sich dank weichem Löschen ebenso umkehren.

### 6.3 Präsenz und Soft-Lock

- Präsenz liegt am Seitendokument (Cursor, Auswahl, gerade bearbeitetes Element) und am Projektdokument (wer ist auf welcher Seite).
- Der Server setzt Benutzer-ID, Name und Farbe selbst und verwirft abweichende Angaben.
- Der Soft-Lock ist ein Hinweis, keine Sperre. Er verfällt mit der Präsenz.

### 6.4 Kommentare und Änderungsprotokoll

- **Kommentare** liegen in PostgreSQL und laufen über REST. Grund: Prüfer dürfen kommentieren, aber nichts bearbeiten. Im CRDT hätte ein Prüfer Schreibrecht auf das ganze Kommentardokument und könnte fremde Beiträge ändern. Neue Kommentare kommen per WebSocket-Nachricht an. Offline verfasste warten in einer Ausgangsliste.
- **Änderungsprotokoll:** Der Server erkennt je Update die geänderten Objekte und speichert sie mit dem angemeldeten Benutzer der Verbindung. Offline-Änderungen erhalten die Eingangszeit als massgebliche Zeit und die Clientzeit als Zusatz.

### 6.5 Versionsstände, Revisionen, Freigabe

| Begriff | Bedeutung |
|---|---|
| Versionsstand | Benannter Schnappschuss des Projekts, jederzeit |
| Revision | Offizieller Stand einer Schrankdoku mit Index und Änderungstext |
| Freigabe | Prüfer gibt eine Revision frei, danach unveränderlich |

- Gespeichert wird der vollständige Zustand samt SHA-256, dazu bei Freigabe das PDF. Serverseitig gibt es keinen Änderungspfad.
- Nach der Freigabe sind die Seiten und das Schrankdokument am WebSocket schreibgeschützt, bis jemand eine neue Revision eröffnet.
- Das Strukturdokument bleibt beschreibbar, weil andere Schränke darauf arbeiten. Ändert dort jemand etwas, das den freigegebenen Schrank betrifft, erscheint «weicht von Revision B ab». Die freigegebene Revision selbst ändert sich nie [F-12].
- Wiederherstellen schreibt den alten Stand als **neue Änderung**. Parallele Arbeit und Historie bleiben erhalten.
- Vergleich: strukturell (Betriebsmittel, Verbindungen, Klemmen) und grafisch je Seite.

### 6.6 Offline und Schema-Versionen

- Yjs-Zustand liegt in IndexedDB. Als gesichert gilt eine Änderung erst mit Serverbestätigung. Die UI zeigt «n Änderungen ausstehend».
- Der Server schreibt jedes Update in ein Anhänge-Protokoll und verdichtet periodisch. So geht bei einem Absturz kein Zeitfenster verloren.
- Schemaänderungen sind wenn möglich rein ergänzend. Bei einer brechenden Änderung migriert der Server das Dokument, und alte Clients erhalten «Bitte neu laden». Kommt ein Client mit Offline-Änderungen im alten Schema zurück, werden diese nicht eingespielt, sondern als eigene Projektkopie gesichert und zum Abgleich angeboten.
- Zugriff entzogen während offline: Die ausstehenden Änderungen werden serverseitig abgelehnt, der Client bietet einen lokalen Export an [F-14].

---

## 7. Datenmodell

```
Projekt
├─ Anlage (=)                     id, kennzeichen*, name
│   └─ Ort/Schrank (+)            id, kennzeichen*, name, nummerierungsschema, deckblattfelder
│       └─ Seite                  id, nummer*, name*, typ, format, vorlage, reihenfolge
├─ Betriebsmittel                 id, ortId, kennzeichen*, elternId, artikel, funktionen[]
│   └─ Funktion                   id, art (Spule, Schliesser …), anschlüsse[] (bezeichnung*)
├─ Potenzial                      id, name*, art (L, N, PE, 24V …)
├─ Klemmenleiste                  id, ortId, kennzeichen*
│   └─ Klemme                     id, nummer*, stockwerke[], art, brücken[], reserve
├─ Kabel                          id, kennzeichen*, typ, von/bis-Ort
│   └─ Ader                       id, bezeichnung*, farbe, querschnitt
└─ Referenz                       id, art, quelle, ziel | freitext, status, modus

Seite (eigenes Dokument)
├─ Darstellung                    id, betriebsmittelId, funktionId, symbolId, x, y, drehung, spiegelung
├─ Verbindung                     id, endpunkt A/B, stützpunkte, potenzialId, ader (nummer*, farbe, querschnitt), kabelAderId
├─ Verbindungspunkt, Abbruchstelle, Text, Form, Bild
```

`*` = Mehrwertfeld mit Modus `auto` oder `manuell`. Manuell gesetzte Werte sind fixiert, sichtbar markiert und von der Neunummerierung ausgenommen. Entsperren ist möglich.

**Aufbauzeichnungen (freigegeben am 15.12.2026, noch nicht umgesetzt).** Ergänzung zum Baum, Entwurf `docs/superpowers/specs/2026-12-15-disposition-front-design.md`, Entscheide in Abschnitt 13:

```
Seite (Struktur)                      typ auch front, layout; Massstab je Seite (1:1, 1:2, 1:5, 1:10)
Seite (eigenes Dokument)
├─ Gehäuse/Türe/Montageplatte         id, pos, w, h, art (plate, door, enclosure)      panels
├─ Ausschnitt                         id, pos, form (round, rect), w, h                cutouts
└─ Tragschiene (Stufe 2)              id, y, x1, x2, profil (35x7.5)                   mountingRails
```

Besitzer ist die Seite. Geräte bleiben Darstellungen derselben Betriebsmittel wie im Stromlaufplan. Stufe 1 (Front) hebt das Schema von 14 auf 15, Stufe 2 (Disposition) auf 16.

- **Netzliste:** Verbindungen hängen an Anschlüssen (Darstellung + Anschluss-ID) oder Verbindungspunkten, nicht an Koordinaten. Netze entstehen durch Zusammenfassen verbundener Endpunkte über Seiten und Abbruchstellen hinweg. Beim Verschieben werden nur Stützpunkte neu gelegt.
- **Widersprüche im Netz** (zwei benannte Potenziale verbunden) werden gemeldet, nicht still zusammengelegt.
- **Referenzen:** `status` ist `verknüpft`, `offen`, `ungeprüft` (Freitext) oder `konflikt`.
- **Validierung:** Zod-Schemas sind die Quelle, TypeScript-Typen werden daraus abgeleitet.

### 7.1 Pfadraster (F-07)

| Ebene | Wirkung |
|---|---|
| Projekt | Anzahl Pfade je Format (A3 quer, A4 hoch, A4 quer) |
| Schrank | Übersteuert einzelne Formate; ohne Angabe gilt der Projektwert |

- Erlaubt sind 1 bis 10 Pfade je Format [Vorschlag: dieselbe Obergrenze auch für A3].
- Startwert 10 für alle Formate [Vorschlag].
- Die Pfade teilen die Zeichenbreite gleichmässig. A4 wird auf A3-grosser Zeichenfläche gezeichnet (A4 quer wie A3 quer, A4 hoch wie A3 hoch, 297 mm breit) und im PDF auf echtes A4 verkleinert (Massstab ≈ 71 %). Bei A4 hoch mit 10 Pfaden bleiben so rund 27 mm je Pfad statt 18 mm. Vorgabe Zeilen: 6 bei allen drei Formaten.
- Der Pfad eines Elements wird aus seiner Lage berechnet und nicht gespeichert. Eine geänderte Anzahl verschiebt keine Elemente, aktualisiert aber alle Verweise (Seite.Pfad). Die Oberfläche weist vor dem Ändern darauf hin.
- Kennzeichen nach dem Schema Seite+Pfad ändern sich erst durch eine Neunummerierung mit Vorschau, fixierte nie.
- Freigegebene Revisionen bleiben unverändert.
- Gespeichert im Strukturdokument (Projekt und Schrank) als rein ergänzende Schemaerweiterung, Umsetzung in Phase 2.

### 7.2 Schienen, mehrpolige Leitung, Zeilen und Verweisformat (freigegeben am 30.11.2026)

Entwurf: `docs/superpowers/specs/2026-11-30-schienen-design.md`. Weg «Schiene als eigenes Objekt» am 30.11.2026 vom Auftraggeber gewählt.

- Neue Objektart `rails` im Seitendokument; Abgriffe sind Verbindungspunkte mit `railId`. Fortsetzungen und Verweise werden je Schrank und Potenzial abgeleitet.
- Potenziale erhalten Linien- und Abgriffart, dazu Schienensätze je Projekt. Rein ergänzend, Dateiformat Version 7.
- Mehrpolige Leitung: 1 bis 5 Pole in einem Zug, als einzelne Verbindungen gespeichert.
- Alle Beschriftungen einer Darstellung (Kennzeichen, Anschlüsse, Querverweise, Kontaktspiegel) sind einzeln verschiebbar (Auftraggeber, 30.11.2026).
- Fadenkreuz, ziehbare Leitungsteilstücke, selbsttätiges N/PE beim Zeichnen und Farben je Potenzial (Auftraggeber, 30.11.2026).
- Kontakte eines Geräts erhalten fortlaufende Ordnungsziffern (11/12, 21/22, 33/34); Löschen ändert die übrigen nicht (Auftraggeber, 30.11.2026).
- Der «Verwendungszweck» steht als Freitext beim Kennzeichen und erscheint in der Betriebsmittelauswahl (Auftraggeber, 30.11.2026).
- Abschlaufen an Anschlüssen (schräg, ohne Punkt) und zuschaltbares Einrasten auf Zeilen- und Spaltenmitte (Auftraggeber, 30.11.2026).
- Zeitrelais, Schrittschalter und verzögerte Kontakte in der Grundbibliothek (Auftraggeber, 30.11.2026).
- Standortfelder je Schrank (Gebäude, Gebäudeteil, Raum) und Baumansicht «nach Standort» (Auftraggeber, 30.11.2026).
- Zeilen A–F im Heftrand, Anzahl je Projekt und Schrank. Verweise `13.1` oder `13/1` je Projekt.
- «Spalte mittig» rastet den linkesten Anschluss (bevorzugt einen nach oben oder unten zeigenden) statt des Einfügepunkts, seit 02.12.2026 bei Symbolen mit Pfadmitte (`pathX`) diese (Abschnitt 13, Symbol-Look); bei «Zeile mittig» liegt die Mitte eines Schienensatzes in der Zeilenmitte (gemeldet bzw. gewünscht vom Auftraggeber, 01.12.2026).
- QElectroTech-Import: Feste Texte mit 90 oder 270 Grad stehen senkrecht, kleine Schriften bleiben klein, ein Kennzeichen in der Zeichnung kommt links daneben (Textlage vom Auftraggeber gemeldet, 01.12.2026). Dunkle Flächen, auf denen etwas liegt, bleiben ungefüllt.
- Seitenauszüge bleiben zwischen altem und neuem Stand lesbar, weil Clients auf Schema 6 zugelassen bleiben: Vorhandene Felder behalten ihre Form, Neues kommt als eigenes Feld mit Vorgabe dazu (Aufbau 7, Nachweis `shared/test/extract-compat.test.ts`).
- Gleichnamige lebende Potenziale sowie gleichzeitig gesetzte Namen von Potenzialen und eigenen Schienensätzen meldet die Prüfung; ein Klick führt zum Namen. Zusammengeführt wird nichts, Fortsetzungen hängen weiter an der ID.
- **Schienen auftrennen (Auftraggeber, 02.12.2026).** Entwurf: `docs/superpowers/specs/2026-12-02-schienen-trennen-design.md`. Eine Schiene lässt sich in den Eigenschaften auf ein **neues** Potenzial umhängen (Befehl `splitRailPotential` in `shared/src/rails.ts`), etwa für einen zweiten 24-V-Kreis mit eigenem Netzteil. Das neue Potenzial übernimmt Linienart, Abgriffart und Farbe des bisherigen; ein vorhandener lebender Name wird abgelehnt. Wahlweise folgen die gleichnamigen Schienen der späteren Stromlaufplan-Seiten desselben Schranks. Leitungen mit von Hand gesetztem Potenzial behalten es. Ein Schritt, «Rückgängig» stellt alles her. **Kein neuer Zusammenführen-Befehl**: Zurück geht es je Schiene über die Auswahl «Potenzial»; Zusammenführen und Löschen von Potenzialen bleibt offen (Abschnitt 12, «Schienen»).
- **Leitung über ein Gerät (Auftraggeber, 03.12.2026).** Zieht man von einem Anschluss (Klemme) zu einer Schiene und liegt in der Spalte der Pole ein Kontakt oder Schutzorgan der Grundbibliothek dazwischen (jede Kontaktart, auch LS, Sicherung, Hauptkontakte), entstehen je Pol zwei Leitungen: Anschluss → Gerät und Gerät → Schiene, in einem Schritt (`splitAtDevice` und `singlePole` in `shared/src/through-device.ts`, eingehängt im Werkzeug «Verbinden»). PE hat am Gerät keinen Anschluss und bleibt eine direkte Leitung; fehlt er an einem Ende, wird er wie bisher übersprungen. Pole genau über einem Anschluss des Geräts gehören dorthin; die übrigen folgen der Reihenfolge der Spalten, auch wenn Klemmen und Geräteanschlüsse nicht im selben Abstand stehen (Spielraum 10 mm seitlich; ein N-Pol geht nur an einen N-Anschluss; ein Pol über einer vollen Spalte bleibt direkt). Pole, die am Gerät vorbeilaufen (PE), werden nach dem Teilen neu geführt, hinter den geteilten, damit sie nicht dem Umweg der ungeteilten Leitungen um das Gerät folgen. **Polzahl vorgegeben (Auftraggeber, 03.12.2026, Abweichung von «An eine Klemme bleibt es bei der Vorgabe»):** Eine Klemme aus einer lückenlosen Reihe von Leiterklemmen derselben Leiste (Klemmenart ausser «standard» oder Nummer L, L1 bis L3, N, PE) an einem Schienenstapel von mindestens zwei Schienen verbindet alle Leiter ab der angeklickten Klemme, dazu N und PE davor, höchstens so viele wie Schienen und höchstens 5 (`defaultPolesBetween` mit den Klemmen). Nummerierte Klemmen, einzelne Schienen und Klemme an Klemme bleiben bei 1. Mehrere Geräte: das mit den meisten passenden Polen, dann das nächste zum Anfang. Ist ein Anschluss des Geräts voll oder fehlt der Gegenpol, bleibt der Pol bei der durchgehenden Leitung. Nur zwischen Anschluss und Schiene, nie zwischen zwei Anschlüssen. Nichts wird gespeichert, nur die Vorschau und die angelegten Leitungen ändern sich.

Umgesetzt am 01.12.2026, wartet auf Abnahme; Protokoll und Messwerte in Abschnitt 12. Das Ziel von höchstens 50 ms Median je Verschiebung bei 2000 Seiten mit Schienen war zuerst verfehlt (54 bis 57 ms) und ist seit der schrittweisen Auswertung der Netzprüfung eingehalten (24 bis 25 ms, gemessen am 01.12.2026).

**Aderfarben (freigegeben am 01.12.2026, umgesetzt auf dem Zweig `farben`, wartet auf Abnahme).** Entwurf: `docs/superpowers/specs/2026-12-01-farben-design.md`. Farbe und Farbbezeichnung werden einmal am Potenzial gewählt und gelten für alle Leitungen dahinter.

- **Farbtabelle je Projekt** (Objektart `wireColors` im Strukturdokument): Kürzel (Mehrwertfeld), Farbe, wahlweise zweite Farbe, Nutzung als Freitext, Reihenfolge, weich löschbar. Potenzial und Leitung verweisen mit `colorId` darauf, nie über das Kürzel. Neue Projekte erhalten die Vorlage (BR, SW, GR, HBL, GNGE, RT, DBL, WS-DBL, WS-RT, OR, WS, VI); bestehende über «Standardtabelle übernehmen». Schema 8 mit Migration und Testdatei 7, nur zusätzliche, wahlfreie Felder: `MIN_CLIENT_SCHEMA` bleibt 6, `EXTRACT_VERSION` bleibt 7.
- **Rangfolge am Ort:** Eintrag an der Leitung, freie Linienfarbe, Eintrag am Potenzial, freie Potenzialfarbe. Das Textfeld «Aderfarbe» färbt nichts; ist es ausgefüllt, steht sein Text anstelle des Kürzels. Ein Verweis auf einen gelöschten oder unbekannten Eintrag zeichnet die Leitung schwarz ohne Kürzel (kein Rückfall auf die nächste Quelle) und wird gemeldet, nichts wird bereinigt.
- **Vererbung** (`shared/src/pass-through.ts`, nur Darstellung, Netzliste, Prüfungen, Klemmenplan und Listen bleiben unberührt): Je Pol getrennt (1→2, 3→4, 5→6, N→N2) läuft das Potenzial durch Sicherungen, Leitungsschutzschalter, FI, FI/LS, Motorschutzschalter, Überlastrelais, Hauptkontakte, Hauptschalter, Klemmen und Steckverbinder; es endet an Verbrauchern, Wandlern, Spulen, Überspannungsableitern, Steuerkontakten und an Hersteller- oder importierten Symbolen. **Ein eigenes Potenzial gewinnt immer:** Eine Leitung mit eigenem Potenzial (Schiene oder von Hand an der Leitung, über Verbindungspunkte bis zum nächsten Gerät) behält es; geerbt wird nur an Leitungen ohne eigenes. Sie sind Quelle und Grenze zugleich. Erreichen eine Leitung ohne eigenes Potenzial verschiedene Potenziale, bleibt sie schwarz und ohne Kürzel. Gilt je Seite, nicht über Abbruchstellen hinweg. **Das Potenzial einer Abbruchstelle ist Quelle** (Auftraggeber, 01.12.2026, wie eine Schiene oder ein Potenzial an der Leitung): Das Netz, das an ihrem Anschluss endet, nimmt es als eigenes Potenzial. Widerspricht es einem anderen eigenen Potenzial desselben Netzes, bleibt das Netz schwarz und ohne Kürzel. Ohne Potenzial an der Abbruchstelle färbt sie nichts; Netzliste, `netPotentials` und Prüfungen bleiben unverändert.
- **Darstellung:** Linie in der Farbe, zweifarbig als abwechselnde Abschnitte (300 × 300, gestrichelte Linien behalten ihre Lücken). **Weiss wird als Hellgrau gezeichnet**, auch eine freie Farbe, die weiss ist (`#c0c0c0`); bei Weiss mit zweiter Farbe nehmen Text und Punkte die zweite. Das Kürzel steht einmal je zusammenhängender Leitung zwischen zwei Geräten am längsten geraden Stück; abschaltbar («Farbkürzel anzeigen», Vorgabe ein, Projekteinstellung). Schwarzweiss-PDF: ohne Farben, Kürzel bleiben.
- **Prüfungen:** doppelte Kürzel, widersprüchliche gleichzeitige Änderungen und Verweise auf Gelöschtes (`color-missing`). **Hinweise zu gelöschten Farben an Leitungen erscheinen nur auf der geöffneten Seite** (Prüfung je Seite wie die übrigen Leitungsprüfungen); an Potenzialen immer.
- **Dokumentation:** Blatt «Farben» je Schrankdokumentation (Kürzel, Farbmuster, Nutzung), entfällt bei leerer Tabelle. **Ein Schrank ohne Inhalt erhält bei gefüllter Tabelle damit Verzeichnis und Blatt «Farben**», nicht mehr nur das Deckblatt.
- **Ältere Clients (Schema 6/7):** Sie können Leitungen teilen oder einfügen, ohne `colorId` mitzunehmen, und schreiben das freie Farbfeld; der neue Stand ignoriert dieses, solange `colorId` gesetzt ist.
- **Schienensätze und Vorlage:** Das Setzen jedes Schienensatzes (auch eigener) gibt vorhandenen Potenzialen L1, L2, L3, N und PE ohne Farbe den Eintrag der Vorlage nach Namen (Entscheid D); vorhandene Werte bleiben.
- **Die Nutzungstexte der Vorlage (L1, L2, L3, N, PE, Steuerspannung, Fremdspannung …) sind gegen keine Norm geprüft** (F-08). Sie stammen vom Auftraggeber und lassen sich in der Tabelle ändern.

Danach, je mit eigenem Entwurf: Klemmenblöcke, Loxone-Darstellung, WAGO und Netzwerk.

**Loxone-Darstellung:** Muster am 30.11.2026 vom Auftraggeber angenommen (`docs/superpowers/specs/2026-11-30-loxone-muster.svg`, 1:1, 5-mm-Raster). Die Annahme gilt für das Aussehen, nicht für die Anschlüsse. Vor der Umsetzung zu klären:

- Zuordnung `LINK+`/`LINK-` zu `BU`/`WH`.
- Relay Extension: Versorgung einfach (bisherige Bibliothek) oder doppelt (Schema des Auftraggebers).
- Tree Extension: Klemmen und Lage von Left/Right.

### Projektdatei

ZIP mit `manifest.json` (Formatversion, Prüfsummen), `project.json`, `pages/*.json`, `symbols/`, `assets/` und optional Versionsständen. Import prüft Grösse, Anzahl, Pfade und Schema vor dem Schreiben. Ältere Versionen durchlaufen Migrationen, jede mit Testdatei. Konten und Rollen sind nicht enthalten.

---

## 8. PDF und Druck

**Entscheid [Vorschlag]: pdfkit im Server-Worker.** Massgenau, klein, rund 9-mal schneller im Versuch, und das Server-Image braucht keinen Browser. Nachteil: Formen und Text müssen über das Szenenmodell laufen. Das ist ohnehin vorgesehen.

Ablauf:

1. Der Server kodiert alle betroffenen Dokumente in einem Zug: geladene aus dem Speicher, übrige in einer Datenbanktransaktion. Ergebnis ist ein unveränderlicher Stand mit Zeit und Prüfsumme.
2. Auswertung und Prüfungen laufen auf diesem Stand. Offene Fehler erscheinen vor dem Export.
3. Ein Worker-Thread erzeugt das PDF. Lange Exporte laufen als Auftrag mit Fortschritt.

- Querverweise sind interne Links, wenn das Ziel im Export enthalten ist, sonst Text.
- Verweise in andere Schränke stehen ausgeschrieben, z. B. `=A1+S2/4.3 -X1:5 (Ader 3 BN)`.
- Jede Schrankdoku hat eine eigene Seitennummerierung.
- S/W wird beim Rendern gesetzt, Linienarten ersetzen Farbunterscheidung.
- Drucken heisst: PDF öffnen und mit 100 % drucken. Ein Kontrollmass am Blattrand ist zuschaltbar.
- PDF-Export braucht den Server. Offline steht er nicht zur Verfügung.

Tests lesen das PDF mit pdf.js zurück: Seitenmass, Text, Schriften, Lesezeichen, Linkziele, keine Rasterbilder ausser Logos.

---

## 9. Symbole

### 9.1 Format

Eine JSON-Datei je Symbol: `id`, `version`, `name`, `kategorie`, `kennbuchstabe`, `geometrie` (Formen in 1/100 mm), `anschlüsse` (ID, Bezeichnung, Lage, Richtung, Pflicht), `textfelder`, `pfadmitte` (`pathX`, optional, Vielfache von 2,5 mm), `quelle`, `lizenz`, `urheber`, `prüfstatus`.

SVG wird beim Import in eigene Formen umgewandelt und nie roh eingebettet. Skripte, externe Verweise und Fremdobjekte können so gar nicht ins Dokument gelangen.

### 9.2 IEC 60617

Die Datenbank ist kostenpflichtig und lizenziert. Voltaro übernimmt daraus nichts. Ich habe keinen Zugang dazu und würde die Grundbibliothek selbst zeichnen, nach allgemein gebräuchlicher Darstellung und mit `prüfstatus: ungeprüft`. Eine Normkonformität wird nicht behauptet, bis du oder eine Fachperson geprüft hat [F-04].

### 9.3 QElectroTech: Lizenz gelesen

Quelle: `ELEMENTS.LICENSE` im Quellspiegel von QElectroTech (Abruf 30.11.2026) sowie CC BY 3.0, Abschnitt 4. Keine Rechtsberatung.

| Fall | Bedingung |
|---|---|
| Nutzen, ändern und in Schaltpläne einbauen | Ohne Bedingung, unabhängig von der Lizenz des Plans |
| Sammlung ganz oder teilweise **ausserhalb eines Plans** weitergeben (Repo, Bibliothek, Docker-Image, Bibliotheksexport) | CC BY 3.0 |
| Als Beispieldaten zum Erstellen von Modellen für maschinelles Lernen verwenden | **Nicht erlaubt** |
| Gewährleistung | Keine |

CC BY 3.0 verlangt bei Weitergabe im Kern: Lizenztext oder Link beilegen, Urheber und Titel nennen, Änderungen kennzeichnen, Hinweise erhalten, keine zusätzlichen Einschränkungen oder technischen Schutzmassnahmen, keine Unterlizenzierung, keine vorgetäuschte Unterstützung durch die Urheber. Die Lizenz verlangt nicht, Voltaro selbst unter CC BY zu stellen.

Folgen:

- Der Importer hält Urheber, Quelle, Lizenz und «geändert: ja» je Symbol fest. Bibliotheksexporte enthalten automatisch eine Namensnennung.
- **Projektdateien** enthalten eingefrorene Symbole. Ob das noch «im Plan» ist, ist unklar. Die Angaben reisen deshalb vorsichtshalber mit.
- **KI-Klausel:** Importieren ist kein Modelltraining. Ich kann aber nicht zusichern, wie Sitzungsinhalte später verwendet werden. Stand 30.11.2026: Der Importer entstand mit selbst geschriebenen `.elmt`-Dateien, abgerufen war nur die Lizenzdatei. Seit dem 01.12.2026 dürfen einzelne Elemente zum Entwickeln und Prüfen gelesen werden, und es wurden welche gelesen (F-05 Nachtrag in Abschnitt 13). Tests im Repo verwenden weiterhin selbst geschriebene Dateien.

Entscheid nötig: [F-05].

### 9.4 KNX und Loxone

- Neutrale Gerätekästen ohne Logos. «KNX» und «Loxone» erscheinen nur als beschreibende Namen [F-06].
- Anschlussbelegungen ausschliesslich aus offiziellen Datenblättern, je Symbol mit Dokument, Ausgabe und Abrufdatum. Alles andere `ungeprüft`, mit sichtbarer Marke im Editor.
- Die Nutzungsbedingungen von Loxone konnte ich nicht lesen (Abruf mit HTTP 403). Übernommen würden nur technische Fakten (Klemmenbezeichnungen), keine Grafiken oder Texte.
- Netzteile und Zähler (`shared/src/vendor-power.ts`, Entwurf `docs/superpowers/specs/2026-12-01-bauteile-design.md`): 59 Symbole, ein Symbol je Typ, aus bereitgestellten Datenblättern abgelesen, nicht gegengeprüft. Die Weidmüller-Blätter sind ohne Abrufdatum bereitgestellt; die Quelle nennt Anleitung, Ausgabe und Artikel.
- DMX4ALL (`shared/src/vendor-dmx4all.ts`, Entwurf `docs/superpowers/specs/2026-12-01-dmx4all-design.md`): 72 Symbole, ein Symbol je Produkt, aus 64 Handbüchern abgelesen, nicht gegengeprüft. Version 2: Gruppenbalken wie bei Loxone (einfache Variante), Kanalträger (Abschnitt 13).
- **Ausnahme Waveshare** (Auftraggeber, 01.12.2026): Für die drei Modbus-POE-Relaisbaugruppen 24964, 27876 und 30544 (`shared/src/vendor-waveshare.ts`) lagen keine Datenblätter vor; die Anschlüsse stammen aus Herstellerbildern, abgerufen am 30.11.2026, nicht gegengeprüft.
- Siemens LOGO! (`shared/src/vendor-siemens.ts`, Entwurf `docs/superpowers/specs/2026-12-01-logo-design.md`): 19 Symbole. Die Siemens-Dokumente wurden auf Anweisung des Auftraggebers am 01.12.2026 von cache.industry.siemens.com abgerufen; abgelesen, nicht gegengeprüft.
- WAGO 750 (`shared/src/vendor-wago.ts`, Fronten in `wago-front.ts`, Entwurf `docs/superpowers/specs/2026-12-01-wago-design.md`): 173 Module, je Schemasymbol und Front, aus Datenblättern und Handbüchern von wago.com abgelesen, nicht gegengeprüft.

---

## 10. Sicherheit

| Bereich | Massnahme |
|---|---|
| Anmeldung | Argon2id, Parameter in der Konfiguration, Ratenbegrenzung je Konto und IP, keine Rückmeldung, ob ein Konto existiert |
| Sitzung | Serverseitig, Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, nur Hash der Sitzungs-ID in der DB, CSRF-Schutz für schreibende Anfragen |
| WebSocket | Sitzungs-Cookie beim Verbindungsaufbau, Prüfung des `Origin`, Rolle je Dokument, Standard ist «verweigert» |
| Rollenänderung | Wirkt sofort: betroffene Verbindungen werden getrennt oder auf Lesen gesetzt |
| Rollen | Admin, Bearbeiter, Prüfer (kommentieren und freigeben), Leser. Prüfer und Leser sind auf allen Yjs-Dokumenten schreibgeschützt |
| Erster Admin | Einmaliger Befehl auf dem Server, keine Standardpasswörter |
| Registrierung | Geschlossen, Konten legt ein Admin an [F-13] |
| Browser | Strikte CSP (nur eigene Herkunft, keine Inline-Skripte), keine rohen SVG- oder HTML-Inhalte |
| Import | Grenzen für ZIP, XML ohne externe Entitäten, Bilder nur PNG/JPEG nach Prüfung der Signatur |
| CSV | Zellen, die mit `=`, `+`, `-` oder `@` beginnen: siehe unten |
| Protokoll | Anmeldungen, Rollenwechsel, Freigaben. Keine Passwörter, keine Tokens |

**CSV-Besonderheit:** Kennzeichen nach 81346 beginnen mit genau den Zeichen, die Tabellenkalkulationen als Formel ausführen. Standard ist daher ein Export mit Schutzzeichen (`'`), das der eigene Import wieder entfernt. Ein Rohexport ist wählbar, mit Hinweis.

Umfang ab Phase 1: Anmeldung, Rollenprüfung auf REST und WebSocket, Nachweistest «Leser kann nichts ändern», auch mit manipuliertem Client.

---

## 11. Betrieb und Tests

### Deployment

- Compose mit `app` (statische Dateien hinter dem mitgelieferten Webserver oder vom Server ausgeliefert), `server`, `postgres`. Multi-Stage, ohne Root-Rechte, Healthchecks.
- TLS endet am vorgelagerten Reverse Proxy. Doku mit Beispielen für nginx, Traefik und Caddy [F-10].
- Eine Server-Instanz [Vorschlag]. Mehrere Instanzen bräuchten Redis und sind nicht vorgesehen.
- `backup.sh`: `pg_dump` plus Prüfsumme. `restore.sh`: in eine leere Datenbank, mit Prüfung. Ein Test spielt die Sicherung zurück.

### Tests

| Ebene | Inhalt |
|---|---|
| Vitest `shared` | Netzliste, Nummerierung, Verweise, Migrationen, Befehle mit Undo |
| Vitest, eigenschaftsbasiert | Zufällige parallele Änderungen auf mehreren Kopien: alle konvergieren, keine fixierten Werte verändert |
| Vitest `server` | REST und WebSocket gegen echtes PostgreSQL, Rollenmatrix vollständig |
| Playwright | UI, zwei bis vier Browser gleichzeitig, Offline und Wiederverbindung, PDF |
| Leistung | Budgets aus 4.2 |

### Entwicklungsumgebung: Einschränkungen

- **Docker fehlt hier.** Ich kann Compose und Images schreiben, aber nicht starten. Geprüft wird mit `deploy/check-compose.sh` auf einem anderen Rechner [F-11].
- PostgreSQL läuft über `embedded-postgres` ohne Root (Start und Stopp getestet). Das Paket trägt Beta-Versionsnummern und ist nur Entwicklungsabhängigkeit.
- Chromium braucht Systembibliotheken, die lokal unter `~/.cache/pw-libs` bereitliegen. Das funktioniert.

---

## 12. Phasen

Jede Phase endet lauffähig, getestet, committet und mit einem Abnahmeprotokoll (was geht, was bewusst fehlt, Testergebnis). Danach Stopp.

| Phase | Ergebnis | Abnahme durch |
|---|---|---|
| **1 Grundgerüst** | Monorepo, Modell und Schemas, Server mit Persistenz, lokale Konten, Rollenprüfung, Projektbaum live in zwei Browsern, Docker-Dateien | Baum in zwei Browsern bearbeiten; Leser-Nachweistest |
| **2 Editor** | Symbolformat, Grundbibliothek, Platzieren, Verdrahten, Makros, Präsenz, Undo je Benutzer, PDF-Durchstich | Motorstarter gemeinsam zeichnen; PDF massgenau |
| **3 Bezeichnungen und Referenzen** | Nummerierung, Fixieren, manuelle und freie Referenzen, Kontaktspiegel, Prüfungen, Konfliktfenster, Tabellenansicht, CSV | Umbenennen aktualisiert alles; Offline-Konflikt wird sichtbar |
| **4 Klemmen und Kabel** | Klemmeneditor in beide Richtungen, Klemmenplan, Brücken, Stockwerke, Kabel | Umnummerieren wirkt in Plan und Klemmenplan |
| **5 Auswertungen und PDF** | Deckblatt, Inhaltsverzeichnis, Listen, Schriftfeld, vollständiger Export | Einzelner Schrank als eigenständiges PDF |
| **6 Bibliotheken** | `.elmt`-Importer mit Bericht, Symboleditor, Gerätekästen, KNX, Loxone | Nur nach Antwort auf F-05 und F-06 |
| **7 Prüfung und Freigabe** | Volle Rollen, Freigaben, Kommentare, Revisionen, Vergleich, OIDC | Freigegebene Revision nachweislich unveränderlich |
| **8 Härtung** | Offline-Härtung, Backup/Restore, Doku, Beispielprojekt final | Alle Abnahmekriterien |
| **Aufbauzeichnungen, Stufe 1 Front** | Seitenart `front`, Gehäuse und Ausschnitt, Bibliothek «Front 22 mm», Beschriftungsschild, PDF-Teil `fronts`, Schema 15 mit Migration und Tests; keine Tragschienen. Stufe 2 (Disposition) folgt und wird einzeln abgenommen (Abschnitt 13) | Auftraggeber |

Das Beispielprojekt wächst ab Phase 2 mit und dient als Testgrundlage.

Abweichungen innerhalb der vorgegebenen Reihenfolge [Vorschlag]: Das Format der Projektdatei entsteht in Phase 1, weil es Schema und Migrationen früh absichert. Das Änderungsprotokoll wird ab Phase 1 geschrieben, seine Anzeige folgt in Phase 7.

**Phase 1, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Compose ist auf einem separaten Docker-Rechner geprüft (F-11). Bewusst offen: Anzeige abgelehnter Offline-Änderungen hat noch keinen Test und keinen lokalen Export (Phase 8), Typ und Format einer Seite sind noch nicht änderbar (Phase 2).

**Phase 2, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Abweichungen und offene Punkte:

- Die Grundbibliothek liegt in `packages/shared/src/library.ts`, nicht in einem eigenen Ordner.
- Potenziale an Verbindungen folgen in Phase 3. Makros gelten je Projekt, globale Bibliotheken folgen in Phase 6.
- Leitungsführung ohne Hindernisvermeidung; Zwischenpunkte setzt man selbst.
- Seitenöffnung mit 500 Symbolen einschliesslich Laden: 0,7 bis 0,9 s (Software-Rendering). Das Budget aus 4.2 (Erstaufbau ≤ 500 ms) ist so gemessen nicht eingehalten; reiner Aufbau wurde nicht getrennt gemessen. Ziehen und Zoomen: 60 Bilder/s im Median.
- Die Projektdatei enthält noch keine Prüfsummen im Manifest (nur die CRC des ZIP).
- PDF: Stromlaufpläne mit Lesezeichen, noch ohne Querverweis-Links, Deckblatt und Listen (Phase 5).

**Phase 3, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Abweichungen vom Plan:

- Verweisziele und Anschlussbezeichnungen liegen an der Darstellung im **Seitendokument** (nicht als eigene Referenz im Schrankdokument): ein Besitzer, Konflikte direkt am Element, mit der Seite sperrbar.
- Das abgeleitete Dokument ist **eines je Projekt** (`p/{projekt}/derived`), nicht eines je Schrank, weil Rückverweise von überall kommen. Zur Grösse siehe unten.
- **Leistung bei F-02-Grösse, behoben am 30.11.2026.** Die Auswertung baut nur geänderte Seiten neu auf, Beschriftungen entstehen erst beim Abruf, die Auszüge sind kompakter (Version 2). Gemessen in Chromium ohne GPU, künstliches Projekt mit 40 Symbolen je Seite, eine Verschiebung bis zum nächsten Bild (Median aus 12): 500 Seiten 35 ms, 2000 Seiten (80 000 Symbole) 41 ms, grösster Wert 76 bzw. 84 ms. Einmalig bleiben bei 2000 Seiten: Import samt erstem Verbinden 27 s, erste Seite öffnen 1 s. Nicht gemessen: 20 gleichzeitige Benutzer auf so einem Projekt, Speicherbedarf von Browser und Server. Messdaten erzeugt `scripts/make-large.ts`.
- Nachträglich entstehende Mehrwertfelder liegen als flache Schlüssel `feld#eintrag` vor, damit gleichzeitiges erstes Setzen nichts verliert.
- Kein eigenes Konfliktfenster: Hinweise führen zur Stelle, dort wird aufgelöst.
- Offen: automatische Adernummern, Tabellen für Verbindungen, anklickbare Verweise im PDF (Phase 5), Klemmenleisten und Kabel (Phase 4). Suchen/Ersetzen unterscheidet Gross- und Kleinschreibung.

**Phase 4, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Entscheide und Abweichungen:

- Eine Klemmenleiste ist ein Betriebsmittel; Klemmen liegen im Schrankdokument, Kabel und Adern im Strukturdokument. Dateiformat Version 4.
- Konvention: Anschluss 2 des Klemmensymbols ist extern, Anschluss 1 intern.
- Jede Stockwerksebene einer Mehrstockklemme ist eine eigene Klemmenzeile mit Stockangabe.
- Der Klemmenplan wird abgeleitet, nicht gezeichnet; er erscheint im Klemmeneditor und im PDF (je Schrank nach den Stromlaufplänen oder je Leiste). **Im PDF eines Schranks werden die Leisten gepackt** (Auftraggeber, 03.12.2026): Sie stehen nach Kennzeichen sortiert hintereinander auf denselben Blättern (33 Zeilen), jede mit einer Kopfzeile mit ihrem Kennzeichen; so füllen drei Klemmen nicht mehr ein ganzes Blatt. Eine Leiste, die auf ein Blatt passt, wird nie geteilt, sondern beginnt sonst auf dem nächsten Blatt; längere laufen über mehrere Blätter (Kopfzeile wiederholt). Der Export einer einzelnen Leiste und der Klemmeneditor bleiben je Leiste ohne Kopfzeile. «Orientierung an DIN EN 61082-1» ist nicht gegen die Norm geprüft; Spaltenauswahl und Reihenfolge bitte bestätigen.
- Lange Zieltexte werden im Klemmenplan gekürzt (mit «…»), nicht umbrochen.
- Belegung: je Klemmenanschluss eine Verbindung; je Ader höchstens einmal je Schrank und in höchstens zwei Schränken.
- Klemmensymbole aus Plänen vor Phase 4 haben keine Klemme und werden gemeldet; Zuordnung über die Eigenschaften.
- Offen: Kabelliste (Phase 5), Seitentyp «Klemmenplan» im Projektbaum wird nicht verwendet.

**Phase 5, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Antworten dazu (F-15, F-16): keine Hausvorlage, Logo austauschbar, normales PDF ohne PDF/A und Signatur. Neu auf Wunsch: **Legenden** (Betriebsmittel mit Kennzeichen, Beschriftung, Typ, Verwendungszweck).

- Betriebsmittel tragen Beschriftung, Typ, Verwendungszweck, Hersteller und Artikelnummer (Dateiformat Version 5). Legenden wählen nach Betriebsmittelgruppe; vorgegeben ist die Sicherungslegende (Schutzorgane, A4 hoch).
- Schriftfeld: eigene Vorlage in Anlehnung an DIN EN ISO 7200, fachlich ungeprüft, 20 mm hoch, Zellen über Zahlenwerte anpassbar (kein grafischer Editor).
- Logo, Projektfelder, Vorlage, Revisionen und Legenden liegen in den Projekteinstellungen (Logo als Bild im Dokument, höchstens rund 220 KB), **nicht** als Datei in PostgreSQL. So sind sie offline verfügbar und Teil der Projektdatei. Gleichzeitige Änderungen derselben Einstellung: letzter Stand gilt.
- Jede Schrankdokumentation: Deckblatt, Verzeichnis, Revisionen, Stromlaufpläne, Klemmenpläne, Legenden, Stück- und Kabelliste, mit eigener Blattfolge. Die Seitennummern der Stromlaufpläne bleiben.
- PDF-Erzeugung vollständig im Worker, höchstens 4000 Blätter. Gemessen (künstlich, 40 Symbole je Seite): 500 Seiten 8 s, 2000 Seiten 39 s bei rund 2 GB Arbeitsspeicher. Für sehr grosse Gesamtexporte braucht der Server entsprechend Speicher.
- Offen: grafischer Vorlageneditor, Beschriftungsstreifen in Gerätemassen für Verteiler, Gesamt-Stückliste über alle Schränke mit Mengensummen.

**Phase 6, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Einschränkungen und Abweichungen:

- **QElectroTech-Importer, Stand 30.11.2026, nur mit selbst geschriebenen Dateien erprobt.** Er entstand nach Kenntnis des Formats; zu den am 01.12.2026 gelesenen einzelnen Elementen siehe F-05 Nachtrag. Ob die echte Sammlung vollständig und richtig dargestellt wird, zeigt erst der Importbericht und eine Sichtprüfung beim Auftraggeber. Quelle: `qelectrotech/qelectrotech-elements`, festgehaltener Stand `661f5e9` (`QET_URL` änderbar).
- Importiert wird in eine globale Bibliothek in PostgreSQL. Bibliotheken liegen dort und **nicht** als Yjs-Dokumente (`lib/{id}` aus Plan 5.2): Die Sammlung wäre zu gross. Serverbibliotheken sind daher nur online durchsuchbar; platzierte Symbole liegen im Projekt und funktionieren offline.
- Kennbuchstaben importierter Symbole werden aus Pfad und Name geraten, sonst `U`. Elliptische Bögen werden zu Linienzügen. Feste Texte mit 90 oder 270 Grad werden seit dem 01.12.2026 senkrecht übernommen, andere Textdrehungen bleiben mit Hinweis waagrecht. Linienenden und Platzhaltertexte fehlen.
- **Loxone ist weder vollständig noch geprüft.** Die Herstellerseiten weisen automatisierte Abrufe ab (HTTP 403). Die Geräteliste stammt aus Websuchen; Anschlussnamen sind überwiegend Platzhalter. Alle Symbole sind `unverified`. Zur Prüfung nötig: Datenblätter oder Geräteliste vom Auftraggeber.
- Symboleditor: Zeichnen, SVG-Import, Anschlüsse, Gerätekasten. Kein Verschieben oder Verformen einzelner Formen; man entfernt und zeichnet neu.
- Offen: Bibliotheken je Makro und Vorlage über Projekte hinweg.

**Phase 7, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Entscheide, Abweichungen, offene Punkte:

- Sperre bei Freigabe: Schrankdokument und alle Seiten des Schranks (F-12), serverseitig je Verbindung und je Nachricht. Eine Datenbankregel verbietet Ändern und Löschen freigegebener Revisionen. Das gilt für das Programm; wer Verwaltungsrechte auf der Datenbank hat, kann die Regel entfernen.
- Struktureinträge (Name, Nummer, Reihenfolge der Seiten, Löschen im Projektbaum) liegen im gemeinsamen Strukturdokument. Die Oberfläche sperrt sie, **der Server kann das nicht erzwingen** (5.5). Die Revision bleibt davon unberührt, der Vergleich zeigt die Abweichung. Abschnitt 6.5 ist damit so umgesetzt wie beschrieben.
- Offline-Änderungen an einem inzwischen freigegebenen Schrank nimmt der Server nicht an; die Oberfläche meldet es. Sie bleiben auf dem Gerät und **werden eingespielt, wenn dort wieder verbunden wird, nachdem eine neue Revision eröffnet ist**. Eine Sicherung als eigene Kopie (6.6) folgt in Phase 8.
- Neue Revision eröffnen und Wiederherstellen dürfen Bearbeiter und Admin (bestätigt am 30.11.2026).
- Bei der Freigabe schreibt der Server Revisionseintrag, Revisionsindex und Prüfername ins Projekt; sie erscheinen im PDF.
- Kommentare ohne Antworten und ohne Löschen; erledigen darf, wer kommentieren darf.
- Vergleich strukturell und grafisch je Seite; angezeigt werden höchstens 2000 Änderungen und 100 Seiten. Verbindungspunkte nur grafisch.
- Das Änderungsprotokoll gab es schon («Protokoll»); Freigaben stehen zusätzlich im Sicherheitsprotokoll der Datenbank.
- OIDC: Zuordnung beim ersten Mal über die bestätigte E-Mail-Adresse, danach über `iss` und `sub`. Nur gegen einen eigenen Testanbieter geprüft, **nicht gegen authentik**. Abmelden in Voltaro beendet nicht die Sitzung beim Anbieter; eine Sperre dort wirkt erst bei der nächsten Anmeldung (Sitzungsdauer `SESSION_TTL_HOURS`).
- Gemessen (künstlich, 40 Symbole je Seite, 2000 Seiten): Versionsstand 24 s, Einreichen 23 s, Freigabe 35 bis 45 s, Vergleich eines Schranks 38 s, Wiederherstellen 47 s. Währenddessen antwortet der Server meist unter 0,2 s, bei der Freigabe bis 0,8 s, beim ersten Öffnen nach einem Import einmalig bis 7 s. 500 Seiten: 5 bis 11 s.
- Jeder Stand speichert das ganze Projekt (2000 Seiten rund 7 MB). Eine Aufräumfunktion gibt es nicht.

**Phase 8, Stand 30.11.2026: umgesetzt, wartet auf Abnahme.** Entscheide, Abweichungen, offene Punkte:

- Sicherung mit `pg_dump` in eine Datei mit Prüfsumme, Rückspielen nur in eine leere Datenbank. Test gegen PostgreSQL 18.7 mit direkten Client-Programmen; über `docker compose exec` einmal mit `deploy/check-compose.sh` durchgespielt (F-11).
- Nach einem Rückspielen übertragen Browser mit lokaler Kopie neuere Änderungen wieder (Eigenschaft des CRDT, beschrieben in `docs/betrieb.md`). Kein technischer Schutz.
- Abgelehnte Offline-Änderungen: sichern oder verwerfen. Abweichung von 6.6: Die Kopie entsteht auf Wunsch als Projektdatei, nicht selbsttätig als Projekt auf dem Server. Wer nicht verwirft, bei dem fliessen die Änderungen ein, sobald der Server sie wieder annimmt.
- Alte Programmstände werden abgewiesen. Getrennte lokale Speicher für eine künftige brechende Änderung sind nicht gebaut (es gibt noch keine).
- Zusätzlich: Passwort selbst ändern und als Admin neu setzen (fehlte in der Oberfläche), Befehl `cli demo`.
- Behoben: Ein Abbruch einer belegten Datenbankverbindung konnte den Server beenden.
- Beispielprojekt um KNX und Loxone ergänzt.
- Leistung: siehe `docs/betrieb.md`. **20 Benutzer auf 2000 Seiten nicht gemessen** (Speicher des Testrechners), gemessen sind 20 auf 500 und 8 auf 2000 Seiten.

**Loxone-Bibliothek, Stand 30.11.2026** (ersetzt die Angaben zu Loxone in Phase 6): 102 Symbole zu 143 Artikelnummern aus 142 bereitgestellten Datenblättern (`shared/src/vendor-loxone.ts`). Datenblätter nicht im Repo.

- 70 aus dem Anschlussplan abgelesen, 16 nach Aderfarbe oder Foto, 16 Funk- und Steckergeräte ohne Anschlüsse. Ein Durchgang durch Claude, **nicht gegengeprüft**: alle `unverified`.
- Eigene Zusätze: `.1`/`.2`, `+`/`-` für Klemmenpaare; «Dim 1/2» (Nano Dimmer Air), «Ab»/«Auf» (Beschattungsaktor Air, am Gerät Pfeile).
- Kennbuchstaben von mir vorgeschlagen (K Steuern, S Bedienen, B Messen, E Leuchten, M Antriebe, P Melden).
- Nicht übernommen: Antennen, Einbauhalterung, zwei Datenblätter fremder Hersteller. Die früheren Platzhalter ohne Datenblatt (u. a. Motion Sensor Tree, AC Control, Hörmann Tree, Door Lock Air, Wallbox 22 kW, Modbus Tree) sind entfernt.
- Symbolversion 2; Projekte behalten ihre eingefrorenen Platzhalter, bis man sie ersetzt.

**Schienen auftrennen (Abschnitt 7.2), Stand 03.12.2026: umgesetzt, wartet auf Abnahme.** Zweig `schienen-trennen`. Entwurf: `docs/superpowers/specs/2026-12-02-schienen-trennen-design.md`, Plan: `docs/superpowers/plans/2026-12-02-schienen-trennen.md`.

- *Was geht:* In den Eigenschaften einer gewählten Schiene steht das Feld «Name des neuen Potenzials» (vorbelegt mit dem bisherigen Namen und der kleinsten freien Zahl ab 2) und zwei Knöpfe: «Nur diese Schiene abtrennen» und «Ab hier für alle folgenden Seiten abtrennen». Der zweite öffnet erst beim Klick die späteren Stromlaufplan-Seiten desselben Schranks (Hinweis «Folgeseiten werden geladen …») und läuft, sobald alle geladen sind; er nimmt dort alle lebenden Schienen des bisherigen Potenzials mit. Das neue Potenzial kopiert Linienart, Abgriffart und Farbe. Ein vorhandener lebender Name wird mit Hinweis abgelehnt. Alles in einem Schritt, «Rückgängig» stellt Potenzial und Schienen her. Von Hand gesetzte Potenziale an Leitungen bleiben. Fortsetzungspfeile, Verweise, Netzliste und Klemmenplan folgen, weil sie das Potenzial auswerten.
- *Bewusst nicht:* kein Zusammenführen-Befehl (zurück je Schiene über «Potenzial»), kein Löschen von Potenzialen, keine zwei Netze unter demselben Namen. Die offene Zeile zu «Schienen» in Abschnitt 12 bleibt unverändert.
- *Nicht geprüft:* kein Mehrbenutzer-Lauf mit gleichzeitigem Abtrennen; keine Sichtprüfung durch den Auftraggeber.
- *Testergebnis, 03.12.2026:* `npm run check` ohne Befund, Vitest 1180/1180 in 68 Dateien, `npm run build` erfolgreich, Playwright 106/106.

**Schienen, mehrpolige Leitung, Zeilen (Abschnitt 7.2), Stand 01.12.2026: umgesetzt, wartet auf Abnahme.** Zweig `schienen`.

*Was geht*

- Schienensätze (acht eingebaute, eigene je Projekt), Werkzeug «Schiene», Übernahme von der Vorseite, Verschieben und Kürzen; Abgriffe folgen der Höhe.
- Weiterführung mit Pfeil und Verweis je Schrank und Potenzial, auch im PDF; Linienart, Abgriffart (Punkt, durchgeschlauft) und Farbe je Potenzial; PDF wahlweise schwarzweiss.
- Netze, neue Prüfungen, Klemmenplanziele, Kopieren und Makros mit Abgriffen.
- Mehrpolige Leitung mit 1 bis 5 Polen; N und PE werden beim Zeichnen selbst übernommen.
- Zeilen A–F im Heftrand, Verweisformat `13.1` oder `13/1`.
- Fortlaufende Anschlussnummern der Hilfskontakte, Zeitrelais, Schrittschalter, verzögerte Kontakte.
- Verwendungszweck in der Betriebsmittelauswahl, Standortfelder und Baumansicht «nach Standort».
- Fadenkreuz, ziehbare Teilstücke, Einrasten auf Zeilen- und Spaltenmitte, Abschlaufen an Anschlüssen, verschiebbare Beschriftungen.
- Dateiformat Version 7 (Testdatei `v6.voltaro`), Seitenauszug Version 7, `MIN_CLIENT_SCHEMA` bleibt 6.
- «Spalte mittig» nach dem linkesten Anschluss, Schienensatz mittig in der Zeile.
- QElectroTech-Import: senkrechte feste Texte, kleine Schriften, Kennzeichen neben der Zeichnung, keine verdeckenden dunklen Flächen (Importer Version 4; wirkt erst nach neuem Import und nicht auf bereits platzierte Symbole).
- Beispielprojekt mit den Seiten «Kraftabgänge» und «Buskomponenten». Die Vorlage lag dafür nicht vor; die Seiten folgen nur der Beschreibung im Entwurf, neutral benannt.

*Bewusst fehlt*

- Senkrechte Schienen und Schienen ausserhalb von Stromlaufplänen; Potenziale, die selbsttätig durch Geräte weiterlaufen (ausser N und PE); Zeilen in Verweisen; selbsttätiges Ersetzen bestehender Abbruchstellen.
- Eigene Schienensätze liessen sich zu diesem Stand nicht umbenennen oder löschen (nachgeholt in der Nacharbeit vom 01.12.2026).
- Leitungs- und Schienenbeschriftungen sowie Texte innerhalb von Symbolzeichnungen sind nicht verschiebbar. Das gilt auch für feste Texte in der Zeichnung importierter QElectroTech-Symbole. Entscheid des Auftraggebers: Sie bleiben fest, Verschieben ist nicht nötig; das eigentliche Problem, das Kennzeichen auf dem Symbol, ist mit den verschiebbaren Beschriftungen gelöst.
- Klemmenblöcke, Loxone-Darstellung (samt Kanalzuordnung), WAGO, Netzwerk und weitere Herstellersymbole: je eigener Entwurf.

*Bekannte Mängel, aus den Prüfungen der einzelnen Aufgaben offen (Auswahl, nicht abschliessend)*

- Zwischenpunkte einer Leitung folgen einer verschobenen Schiene nicht.
- Zwei Abgriffe derselben Schiene lassen sich aufeinander ziehen; dann liegen zwei Verbindungspunkte an derselben Stelle.
- Laufen zwei gerade, senkrechte Leitungen vom gezogenen Abgriff zu zwei Schienen, kann die zweite beim Ziehen auf der Höhe der anderen Schiene abknicken, wo sie verdeckt ist.
- Mehrpolig: PEN gilt als Phase. Wird für ein fehlendes N oder PE nachgegriffen, kann eine Phase wegfallen, ohne als fehlend markiert zu werden. Phasen vor dem angeklickten Pol bleiben unverbunden.
- Einfügen zwischen zwei bereits verbundenen Abgriffen kann eine doppelte Leitung erzeugen.
- Die Prüfungen zu Abgriffen, Überlappung und Länge von Schienen gelten, wie «offenes Ende», nur auf der geöffneten Seite.
- «Rückgängig» nach einem Schienensatz oder einem selbsttätigen N oder PE kann ein inzwischen anderswo genutztes Potenzial löschen. Zeichnen zwei Personen gleichzeitig oder setzen sie denselben Schienensatz, können Potenziale gleichen Namens entstehen; zwischen ihnen fehlt die Weiterführung. Die Prüfung meldet das. Lösen muss man es von Hand (Schienen auf ein Potenzial legen, das andere umbenennen oder den Hinweis mit Begründung übersteuern); Zusammenführen und Löschen von Potenzialen gibt es in der Oberfläche nicht.
- Aus «keine Farbe» lässt sich Schwarz nicht direkt wählen.
- Eigene Projektfelder mit den Namen `building`, `section` oder `room` werden von den Standortfeldern überdeckt.
- Abgriffe an einer gelöschten Schiene lassen sich nicht senkrecht verschieben.
- Bei Abgriffart «durchgeschlauft» kann eine Abbruchstelle als Nachbar auf der Schiene erscheinen.

*Behoben nach der Abschlussprüfung des Zweigs, 01.12.2026*

- Clients auf dem Stand `main` (Schema 6) verwarfen jede Seite mit zwei Leitern an einem Anschluss, weil `m` im Seitenauszug länger geworden war; der neue Stand wies lokal gespeicherte Auszüge von `main` ab. Jetzt steht die Leiterzahl in `mc`, `r`, `a` und `mc` haben Vorgaben, Aufbau 7. Beide Richtungen sind mit dem wortgleich übernommenen alten Schema getestet. Der alte Stand liest eine Gegenstelle an einer Schiene wie ein offenes Ende; meldet er einen Potenzialwiderspruch an einer Schiene, führt der Sprung nur auf die Seite.
- Doppelte Potenziale blieben ohne Hinweis, ebenso gleichzeitig gesetzte Namen eigener Schienensätze in der Prüfliste. Beides wird gemeldet.

*Behoben in der Nacharbeit vom 01.12.2026* (`9c995d3` bis `c4edb45`): Eigene Schienensätze lassen sich umbenennen und löschen. Hinweise ohne Sprungziel fangen Klicks nur noch im Werkzeug Auswählen ab; Verweistexte mit Sprungziel springen in allen Werkzeugen weiterhin (gewollt). Ein quer gezogenes Teilstück an einem Abgriff nimmt den Abgriff auf seiner Schiene mit. Waagrechte Pfeiltasten verschieben keine Schiene senkrecht, und eine Schiene ausserhalb der Zeichenfläche bewegt sich nie gegen die gewünschte Richtung. Die Hinweise zu fehlenden und übersprungenen Polen stehen als Text auf der Zeichenfläche statt nur als Erklärtext an der Marke.

*Entwicklungsdatenbanken:* Der Aufbau der Seitenauszüge hat sich auf dem Zweig mehrfach geändert, einmal ohne Versionswechsel. Der Server baut Auszüge eines anderen Aufbaus (aktuell 7) beim Öffnen neu auf; mit einer Datenbank aus einem früheren Stand dieses Zweigs ist das nicht erprobt. Lokal im Browser gespeicherte Auszüge der Zwischenstände 4 bis 6 verwirft der neue Stand, bis sie vom Server ersetzt sind. Fehlen dort Seiten in Verweisen oder Prüfungen, die Entwicklungsdatenbank neu aufbauen. Vorhandene Kontakte werden nicht selbsttätig neu nummeriert.

*Ungeprüft*

- Symbolzeichnungen (auch die neuen Zeitrelais und Kontakte) und Linienarten sind nicht gegen Normen geprüft; keine Aussage zur Normkonformität.
- Anschlüsse und Zuordnung der Busadern im Beispielprojekt (KNX, Loxone) sind ungeprüft.
- Docker und Compose wurden mit diesem Stand **nicht** ausgeführt (kein Docker hier).
- Die QElectroTech-Sammlung wurde nicht als Ganzes importiert oder geprüft. Gelesen wurden nur einzelne Elemente (F-05 Nachtrag in Abschnitt 13).
- Keine Sichtprüfung durch den Auftraggeber, auch nicht der Darstellungsentscheide beim Abschlaufen (Versatz 2,5 mm, Rücksprung).
- `main` samt der Korrektur an QElectroTech-Anschlussstrichen (`f086f40`) ist in den Zweig übernommen (`c026d37`).

*Testergebnis, 01.12.2026:* `npm run check` ohne Befund, Vitest 472/472 in 29 Dateien (darunter der Zufallstest mit Schienen, 40 Startwerte, drei Kopien), `npm run build` erfolgreich, Playwright 53/53.

*Testergebnis nach der schrittweisen Netzprüfung, 01.12.2026:* `npm run check` ohne Befund, Vitest 497/497 in 30 Dateien, `npm run build` erfolgreich, Playwright 62/62.

*Testergebnis nach der Abschlussprüfung, 01.12.2026 (aktueller Stand):* `npm run check` ohne Befund, Vitest 523/523 in 32 Dateien, `npm run build` erfolgreich, Playwright 64/64.

*Leistung bei 2000 Seiten* (Ziel: Median höchstens 50 ms je Verschiebung; mit Schienen erst verfehlt, nach der Nacharbeit eingehalten)

Messbedingungen: virtuelle Maschine mit 4 Kernen und 8 GB ohne GPU, Node 22; gebaute Oberfläche in Chromium ohne Fenster (1280 × 720), Server und PostgreSQL auf demselben Rechner, ein Benutzer. Projekt aus `scripts/make-large.ts` mit 2000 Seiten, 50 Schränken und 40 Symbolen je Seite; mit Schienen zusätzlich 4 je Seite und 10 Abgriffe (49 statt 39 Leitungen, 9 durchgeschlaufte Anschlüsse). Gemessen von der Pfeiltaste (waagrecht, ein abgegriffenes Symbol) bis zum nächsten Bild; je Durchgang 40 Verschiebungen nach 4 zum Einlaufen, drei Durchgänge abwechselnd.

Erste Messung (Stand der Umsetzung):

| Durchgang | ohne Schienen: Median / 95 % / höchstens | 4 Schienen je Seite: Median / 95 % / höchstens |
|---|---|---|
| 1 | 22 / 32 / 32 ms | **57** / 127 / 139 ms |
| 2 | 21 / 26 / 32 ms | **56** / 137 / 177 ms |
| 3 | 21 / 30 / 34 ms | **54** / 98 / 104 ms |

Nacharbeit vom 01.12.2026, «Werte Schienenprüfungen schrittweise aus»: vorher (Stand `c4edb45`) und nachher mit denselben, neu erzeugten Dateien, je frisch gebaut, nacheinander auf demselben Rechner ohne andere Last:

| Durchgang | vorher ohne / mit Schienen: Median / 95 % / höchstens | nachher ohne / mit Schienen: Median / 95 % / höchstens |
|---|---|---|
| 1 | 22 / 27 / 37 ms; **56** / 130 / 131 ms | 20 / 30 / 31 ms; **25** / 33 / 38 ms |
| 2 | 20 / 24 / 25 ms; **55** / 166 / 175 ms | 23 / 67 / 69 ms; **24** / 30 / 36 ms |
| 3 | 20 / 28 / 36 ms; **54** / 108 / 121 ms | 21 / 27 / 35 ms; **25** / 91 / 105 ms |

- Der frühere Wert von 41 ms (Phase 3) ist nicht direkt vergleichbar: anderer Programmstand und andere Messung.
- Ursache laut Einzelmessung der Rechenschritte (Node, ohne Bildschirm, `scripts/measure-steps.ts`, zwei Läufe): Die Hinweisliste wurde bei jeder Änderung über alle Netze aller Seiten neu gebildet, mit Schienen rund 20 000 Potenzialeinträge der Abgriffe und 8000 Schienen. Vorher 65 bis 67 ms mit, 1,5 bis 1,7 ms ohne Schienen; Summe aller Schritte 73 bis 76 ms bzw. 6,3 bis 6,8 ms.
- **Behoben:** Je Seite fasst `build` in `shared/src/refs.ts` die Netze zu Teilen zusammen. Teile, die nur am Potenzial ihrer Schienen hängen und nur dieses tragen, ändern an keinem Netz die Potenziale und gehen nur als Ort einer Meldung ein (je Schienenschlüssel und Seite verzeichnet); Teile ohne Verbindung über die Seite hinaus bleiben nur, wenn sie selbst widersprechen. Projektweit laufen nur noch die übrigen Teile (Abbruchstellen, Klemmen, Schienen mit fremdem Potenzial). Nachher: Hinweise 3,9 bis 4,5 ms mit, 1,3 bis 1,4 ms ohne Schienen; Summe 11,6 bis 12,8 ms bzw. 6,5 bis 6,7 ms. Seitenauszug unverändert (Version 6).
- Ergebnis gleich wie vorher: Zufallstest der schrittweisen Auswertung erweitert um Schienen, Abgriffe, Potenziale, Leitungen, Klemmen, Seitenwechsel zwischen Schränken, Umsortieren, Löschen von Seiten, Schienen und Potenzialen; Hinweise werden dabei samt Reihenfolge mit einer Neuauswertung verglichen. Zusätzlich einmalig (nicht im Repo) alter gegen neuen Stand auf 6000 Zufallsständen mit 595 Widersprüchen: gleiche Hinweise in gleicher Reihenfolge.
- Reihenfolge: Doppelte Anschlussnummern wurden in der Reihenfolge gemeldet, in der sie entstanden waren, und wichen so von einer Neuauswertung ab. Sie stehen jetzt in Blattreihenfolge (Test «ordnet die Hinweise unabhängig von der Bearbeitungsfolge»).
- Weiterhin über alle Seiten laufen die Prüfungen je Seite (offene Anschlüsse, Schienen mit gelöschtem Potenzial, Klemmen, Verweise), mit Schienen rund 4 ms. Einzelne Ausreisser beim 95-%-Wert (91 ms in Durchgang 3 mit, 67 ms in Durchgang 2 ohne Schienen) sind nicht untersucht; vermutlich Speicherbereinigung oder Nachladen.
- Öffnen des Projekts bis zur ersten Seite 11 bis 18 s, Import 11 bis 12 s.
- Nachstellen: `scripts/measure-move.mjs` (Tabelle) und `scripts/measure-steps.ts` (Rechenschritte); Aufruf im Kopf der Dateien, Grenzen des Lastprojekts in `scripts/make-large.ts`.
- Nicht gemessen: senkrechtes Verschieben, Verschieben von Schienen, mehrere Benutzer, PDF und Freigabe mit Schienen, Geräte mit vielen Kontakten (im Lastprojekt hat jedes Gerät einen).

*Leitungsführung beim Ziehen* (`wireRoutes` in `shared/src/scene.ts`): eine Seite, ein Symbol wird gezogen, Median aus 80 Schritten, zwei Läufe, derselbe Rechner, Node ohne Bildschirm (`scripts/measure-wires.ts`). «mit allem» zählt Farben, Linienarten und Verbindungspunkte dazu, nicht das Zeichnen im Browser.

| Anordnung | 50 Leitungen | 100 Leitungen | 200 Leitungen |
|---|---|---|---|
| nichts durchzuschlaufen | 0,4 ms | 0,3 ms | 0,5 ms |
| Kette, je Anschluss zwei Leitungen | 1,7–1,9 ms (mit allem 2,6–2,8) | 3,0 ms (4,8–4,9) | 8,0–8,4 ms (11,1–11,7) |
| Abgriffe an Schienen und Kette | 1,7 ms (2,6–2,7), 49 Leitungen | 3,2–3,6 ms (4,9–5,4), 99 | 7,8–8,2 ms (11,2–12,0), 199 |
| alle an einem Anschluss | 1,2 ms (1,9–2,0) | 2,2–2,3 ms (3,8–3,9) | 4,4–4,6 ms (8,3–8,4) |

Der 95-%-Wert von `wireRoutes` blieb in diesen beiden Läufen unter 10 ms; ein weiterer Lauf mit dem Skript im Repo ergab bis 13,4 ms (Kette, 200 Leitungen) bei gleichen Medianen bis auf 0,8 ms. In der Prüfung zum Abschlaufen war zusätzlich eine gezielt ungünstige Anordnung mit 399 Leitungen und rund 510 ms aufgefallen; sie wurde hier nicht erneut gemessen.

*Aderfarben* (Zweig `farben`, 01.12.2026, wartet auf Abnahme; Entwurf und Regeln in Abschnitt 7.2)

Ziel wie bei den Schienen: Median höchstens 50 ms je Verschiebung bei 2000 Seiten (**eingehalten**) und keine spürbare Mehrkosten bei einer Seite mit 200 Leitungen (gemessen, siehe unten). Gemessen auf demselben Rechner wie oben (4 Kerne, 8 GB, ohne GPU, Node 22), «vorher» auf `main` (`614fd9b`) in einem getrennten Arbeitsbaum mit eigener Installation und eigenem Bau, «nachher» auf dem Zweig (`07f0bc3` mit den Änderungen an den Messskripten). Beide Stände lasen **dieselben Skripte** (`make-large.ts`, `measure-move.mjs`, `measure-steps.ts`; `measure-wires.ts` mit einer einzigen Zeile für die alte bzw. neue Farbfunktion) und je eigene, mit dem jeweiligen Stand erzeugte Dateien gleicher Gestalt, weil `main` Schema-8-Dateien nicht liest. `main` kennt weder Farbtabelle noch Vererbung; die Dateien «farben» unterscheiden sich daher nur im Zweig durch Farbeinträge (Vorlage, jede achte Leitung zweifarbig).

Lastprojekte (2000 Seiten, 50 Schränke, 40 Symbole je Seite):

| Datei | Aufbau |
|---|---|
| ohne | Schliesser, keine Schienen, 39 Leitungen je Seite |
| mit | Schliesser, 4 Schienen und 10 Abgriffe, 49 Leitungen (wie in der Messung oben) |
| farben | statt Schliesser einpolige Leitungsschutzschalter (durchgehende Pole), 4 Schienen, alle 10 Abgriffe an L1: Die Kette von 30 Leitungen erbt BR, im Zweig sind alle 49 Leitungen gefärbt und tragen ein Kürzel, jede achte ist zweifarbig (GNGE) |

*Verschiebung im Browser* (`scripts/measure-move.mjs`, Pfeiltaste bis nächstes Bild, 40 Verschiebungen nach 4 zum Einlaufen). Je Datei und Stand zwei Läufe mit je zwei Durchgängen (statt drei Durchgängen in einem Lauf, damit ein Lauf unter drei Minuten bleibt; `DURCHGAENGE=<n>` im Skript), Läufe abwechselnd `main`, Zweig. Angegeben sind die Mediane der vier Durchgänge und ihre Spanne.

| Datei | `main`: Medianspanne (Einzelwerte) | Zweig: Medianspanne (Einzelwerte) |
|---|---|---|
| ohne | 20 bis 23 ms (20, 21, 21, 23) | 20 bis 22 ms (22, 20, 22, 21) |
| mit | 24 bis 29 ms (25, 24, 29, 24) | 24 bis 26 ms (25, 24, 26, 25) |
| farben | 31 bis 33 ms (33, 31, 31, 31) | 31 bis 35 ms (35, 31, 33, 34) |

- 95-%-Werte je Durchgang: ohne 25 bis 39 ms (`main` 30 bis 33, Zweig 25 bis 39), mit 31 bis 95 ms (`main` 31 bis 95, Zweig 32 bis 80), farben `main` 47 bis 96 ms, Zweig 44 bis 98 ms; höchster Einzelwert 317 ms (Zweig, farben, einmal), sonst höchstens 129 ms. Die Ausreisser im ersten Durchgang eines Laufs sind bekannt (Einlaufen, Speicherbereinigung) und nicht untersucht.
- **Ergebnis:** Der Zweig liegt beim Median innerhalb der Streuung von `main`; bei «farben» (Farben und Vererbung wirken nur dort) ist er mit 31 bis 35 gegen 31 bis 33 ms allenfalls 1 bis 2 ms langsamer, bei vier Durchgängen je Stand nicht sicher unterscheidbar. Das Ziel von 50 ms ist überall deutlich eingehalten.
- Die Datei «farben» ist gegenüber «mit» langsamer (31 bis 35 gegen 24 bis 29 ms) auf **beiden** Ständen. Ursache im Lastprojekt, nicht in den Farben: Der erste Leitungsschutzschalter jeder Seite hat einen unbelegten Anschluss, das ergibt 2000 Hinweise «Anschluss offen» (bei den Schliessern entfällt er) und eine längere Hinweisliste je Änderung (Hinweise 9 gegen 4 ms in `measure-steps.ts`).
- Öffnen bis zur ersten Seite 9 bis 20 s, Import 11 bis 20 s; keine Unterschiede zwischen den Ständen, die über die Streuung hinausgehen.
- Verworfen und wiederholt wurden vier Läufe, weil vom vorangehenden Lauf ein Server weiterlief (Prozess samt Abmeldung der Datenbank noch aktiv; Messskript beendet nun die ganze Prozessgruppe). Die Werte oben stammen nur aus Läufen ohne Restprozess.

*Rechenschritte* (`scripts/measure-steps.ts`, Node ohne Bildschirm, 44 Verschiebungen, Median je Schritt, Summe der Mediane; zwei Läufe, Spanne):

| Datei | `main` | Zweig | davon Farben, Kürzel, Linienarten, Verzweigungspunkte |
|---|---|---|---|
| ohne | 6,6 bis 7,6 ms | 6,7 bis 6,9 ms | Zweig 0,4 ms, `main` 0,2 ms |
| mit | 11,1 bis 13,7 ms | 12,5 bis 13,2 ms | Zweig 0,7 ms, `main` 0,6 ms |
| farben | 17,0 bis 17,5 ms | 17,4 bis 20,2 ms | Zweig 1,6 bis 1,7 ms, `main` 0,5 ms |

Die Auswertung selbst (`Auswertung`, `Hinweise`) ändert sich nicht: Die Vererbung ist reine Darstellung auf der geöffneten Seite und läuft nicht über das Projekt.

*Eine Seite mit 200 Leitungen* (`scripts/measure-wires.ts`, Median aus 80 Ziehschritten, Node ohne Bildschirm, drei Läufe abwechselnd `main` und Zweig; «mit allem» wie oben, im Zweig samt Kürzel; neue Anordnung `pole`: Reihenschaltung aus einpoligen Leitungsschutzschaltern, je Zeile von einem Potenzial gespeist, alle 200 Leitungen erben Farbe und Kürzel; auf `main` dieselbe Anordnung ohne Farben):

| Anordnung (200 Leitungen) | `wireRoutes` allein | mit allem, `main` | mit allem, Zweig |
|---|---|---|---|
| nichts durchzuschlaufen | 0,4 ms | 1,0 ms | 1,3 bis 1,4 ms |
| Kette | 7,6 bis 8,1 ms | 10,8 bis 11,5 ms | 11,0 bis 11,4 ms |
| Abgriffe an Schienen und Kette (100 gefärbt) | 7,5 bis 7,9 ms | 10,9 bis 11,3 ms | 12,2 bis 12,6 ms |
| alle an einem Anschluss | 4,2 bis 4,5 ms | 8,0 bis 8,3 ms | 8,3 bis 9,0 ms |
| `pole` (alle 200 gefärbt, vererbt) | 0,5 ms | 1,2 ms | 3,9 ms |

Der 95-%-Wert lag bei «mit allem» im Zweig bis 17,6 ms (Schienen), `main` bis 15,9 ms. Der Mehraufwand für Farbe, Kürzel und Vererbung beträgt bei 200 gefärbten Leitungen rund 1,5 bis 2,7 ms je Ziehschritt. **Nicht gemessen:** das Zeichnen der zweifarbigen Linien im Browser auf einer Seite mit 200 Leitungen (im Lastprojekt höchstens 49 Leitungen je Seite), 20 gleichzeitige Benutzer, Seiten mit sehr vielen Quellen am selben Pol, PDF-Ausgabe mit Farbblatt bei 2000 Seiten.

*Beispielprojekt:* `examples/beispiel.voltaro` neu erzeugt. «Motorabgang Förderband» zeigt die Vererbung: Die drei Zuleitungen mit eigenem Potenzial (BR, SW, GR) geben ihr Kürzel durch Leitungsschutzschalter und Hauptkontakte bis zum Motor weiter (9 gefärbte Leitungen, das Textfeld «Aderfarbe» ist dort leer); «Kraftabgänge» zeigt es ab Schienen mit mehrpoligen Leitungen (35 gefärbte Leitungen, auch zweifarbiges GNGE); «Buskomponenten» zeigt DBL und das zweifarbige WS-DBL für +24 V und 0 V. Test: `shared/test/example.test.ts`.

*Ungeprüft:* Die Nutzungstexte der Vorlage und die Kürzel sind gegen keine Norm geprüft (F-08). Farben und zweifarbige Muster sind nicht am gedruckten PDF und nicht auf einem anderen Bildschirm begutachtet; keine Sichtprüfung durch den Auftraggeber. Docker und Compose wurden mit diesem Stand **nicht** ausgeführt.

*Testergebnis Aderfarben, 01.12.2026:* `npm run check` ohne Befund, Vitest 574/574 in 36 Dateien, `npm run build` erfolgreich, Playwright 69/69 (in drei Teilen: 23, 18, 28).

**Aufbauzeichnungen, Stufe 1 Front, Stand 16.12.2026: umgesetzt, wartet auf Abnahme.** Zweig `front-stufe-1` (`90ae360` bis zum Commit dieses Protokolls). Entwurf `docs/superpowers/specs/2026-12-15-disposition-front-design.md`, Plan `docs/superpowers/plans/2026-12-15-front-stufe-1.md`, Bedienung im Benutzerhandbuch, Kapitel «Front».

*Was geht*

- Seitenart `front` je Schrank, angelegt mit «+ Front» im Projektbaum, mehrere je Schrank möglich. Massstab je Seite 1:1, 1:2, 1:5, 1:10 (Vorgabe 1:5) unter «Massstab» in den Eigenschaften der Seite. Schema 15 mit Migration ohne Umformung und Testdatei `fixtures/v14.voltaro`; `MIN_CLIENT_SCHEMA` bleibt 6 (offener Entscheid in Abschnitt 13).
- Gehäuse (`panels`: Türe, Montageplatte, Gehäuse) und Ausschnitte (`cutouts`: rund, eckig) mit eigenen Werkzeugen, Eigenschaften in mm, im Raster von 2,5 mm geprüft (Befehle in `shared/src/panels.ts`); Verschieben, Löschen, Strg+A und Rückgängig über die vorhandenen Abläufe. Nur ein Klick mit «Ausschnitt» setzt eine runde Bohrung 22,5 mm, Ziehen einen eckigen Ausschnitt von der Mitte aus.
- Bibliothek «Front 22 mm» (`shared/src/front22.ts`): 11 Ansichten (`front22-view:<name>`), Bohrung 22,5 mm, Betätigungen selbst gezeichnet und geschätzt, alle `unverified`, Quelle «Voltaro, eigene Zeichnung», ohne Anschlüsse. Vorschläge aus dem Schemasymbol (`frontSuggestions`).
- «Gerät aus dem Schrank» in der Auswahl einer Front: Betriebsmittel des Schranks, die noch nicht auf der Seite stehen, mit vorgeschlagener Ansicht. Nur so kommt ein bestehendes Betriebsmittel auf die Front; jedes Symbol aus der übrigen Auswahl, auch aus «Front 22 mm», legt ein neues an (so entsteht ein Gerät ohne Plan, etwa ein Summer). Kennzeichen über, Beschriftungsschild (Feld «Beschriftung» des Betriebsmittels) unter jeder Ansicht auf einer Front (`hasFrontLabel`: Funktion `view`, auch WAGO-Fronten und eigene), 2,5 mm auf dem Papier; auf Stromlaufplänen nur bei «Front 22 mm». Umbenennen im Plan wirkt auf der Front.
- Ein Betriebsmittel steht höchstens einmal auf einer Front (Setzen, Zuordnen, Einfügen).
- Zeichnen aus `scene.ts`, Bildschirm und PDF gleich: Rahmen, Pfadnummern und Zeilen im Massstab vergrössert, Schriftfeld «Front (1:5)», bei A4 Gesamtmassstab («Front (1:7,1)»), Geräte massstäblich, Beschriftung und Linien in Papiergrösse. Den Massstab beachtet nur eine Front; `readIndex` liest auf jeder anderen Seite 1. Unten links im Zeichenfeld, über dem Schriftfeld, die **Zahl der Ausschnitte** («Ausschnitte: 3», `openingCountShapes`), berechnet, nicht gespeichert: Ansichten «Front 22 mm» (je eine Bohrung 22,5 mm) plus freie Ausschnitte; WAGO-Fronten und eigene Ansichten zählen nicht; ohne Ausschnitt keine Zeile. Kontrollmass auf Front-Blättern 100 mm (Servertest mit pdfjs, A3 und A4).
- PDF-Teil «Fronten» nach den Stromlaufplänen, im Drucken-Dialog abwählbar; Inhaltsverzeichnis mit Art «Front».
- Auswertung unberührt: Steht ein Gerät auch im Plan, ist die Front nie seine Hauptdarstellung (nur auf der Front: die Front); sie trägt keine Querverweise, zählt in der Stückliste nicht doppelt und erscheint nicht im Symbolverzeichnis. Geräte nur auf der Front sind kein Fehler; ihr Pfad richtet sich nach den vergrösserten Spalten der Front (Suche, Neunummerierung, Kennzeichenvorschlag).
- Rechte: Ein Leser legt auf einer Front-Seite auch mit manipuliertem Client (vor und nach dem Abgleich) weder Gehäuse noch Ausschnitt an und löscht nichts; ein Bearbeiter kann es (`server/test/pages.test.ts`, neu). Der Test war sofort grün und bleibt als Nachweis; gegengeprüft, indem die Rolle vorübergehend auf Bearbeiter stand (dann rot). Keine neue HTTP-Route, `matrix.test.ts` unverändert. Oberfläche für Leser: alles sichtbar, keine Werkzeuge, Massstab gesperrt (`e2e/front.spec.ts`).

*Abweichungen vom Entwurf*

- Anlegen über einen eigenen Knopf «+ Front» statt einer Auswahl der Seitenart (es gab keinen solchen Dialog).
- Kennung der Ansichten `front22-view:<name>` statt `front22:<name>`, damit die Funktion `view` aus der Kennung folgt.
- Kein eigenes Feld für den Massstab im Schriftfeld; der Massstab steht in der Dokumentart «Front (1:x)». Eigene Schriftfeldvorlagen bleiben unverändert.
- Beschriftung, freie Texte und Linienbreiten behalten auf skalierten Seiten ihre Papiergrösse (sonst bei 1:5 unlesbar); die Geometrie der Symbole ist echt.
- Pfadnummern und Zeilen stehen auch auf Front-Blättern (Bildschirm und PDF gleich).
- «Gerät aus dem Schrank» bietet nur Ansichten von «Front 22 mm» an. Andere Ansichten (WAGO-Fronten, eigene Bibliotheken) stehen ebenfalls in der Front-Auswahl und legen wie jedes Symbol daraus ein neues Betriebsmittel an; zuordnen lassen sie sich danach unter «Betriebsmittel».
- Kopieren und Einfügen auf einer Front nimmt nur Ansichten und freie Texte mit, je Betriebsmittel eine; die Kopie wird ein neues Betriebsmittel. Gehäuse und Ausschnitte werden nicht kopiert.
- Die Zahl der Ausschnitte steht als eine Zeile «Ausschnitte: N» unten links im Zeichenfeld, ohne Aufschlüsselung nach Form oder Grösse.
- Kennbuchstabe des Summers `H` (offen, Abschnitt 13).

*Bewusst fehlt (Stufe 2 oder später)*

Tragschienen, Seitenart Disposition (`layout`), TE-Einrasten und TE-Zählung, Zuordnung über den Artikel und Platzhalterkästchen, Prüfung «nicht eingebaut» und Markierung «ausserhalb» (`devices.external`), PDF-Teil `layouts`, Starterliste der Artikel-Fronten. Farbe von Betätigung und Leuchtmelder wird nicht gezeichnet. Keine grafische Gegenüberstellung von Front-Seiten im Vergleich (Gehäuse und Ausschnitte erscheinen dort nur als Objekte). Das Beispielprojekt hat keine Front-Seite.

*Bewusst offen (kleine Punkte aus den Prüfungen der Aufgaben, für Benutzer sichtbar)*

- Kommentarmarken und Notizen sind auf einer Front nicht vergrössert (klein bei 1:5 und 1:10).
- Rasterpunkte zeigen das Papierraster (2,5 mm × Massstab), gerastet wird auf 2,5 mm echt.
- Das Beschriftungsschild lässt sich nicht von Hand verschieben.
- Einfrieren des Symbols und Setzen des Geräts sind zwei Schritte (nicht atomar); ein Fehler dazwischen kann ein ungenutztes eingefrorenes Symbol im Projekt hinterlassen.
- Im Vergleich der Versionsstände fehlen Front-Seiten als Zeichnung.
- Inhaltsverzeichnis: Art «Front» (Einzahl) neben «Stromlaufpläne» (Mehrzahl des Teils).
- Symboleditor (Vorlagen), Einstellungen (Kennbuchstaben) und Legendenkategorien kennen die Ansichten «Front 22 mm» nicht.
- Not-Halt-Pilz und Stellungsmarken ragen über die Bohrung; der Hebel des Wahlschalters liegt knapp am Knopf; Leuchtschalter und Leuchttaster sind bei 1:5 schwer zu unterscheiden.
- Steht eine Ansicht nach dem Setzen noch unausgewertet auf einer Seite, weist das Zuordnen kurz auch auf einem Stromlaufplan eine zweite Ansicht desselben Geräts ab.
- Kein e2e-Nachweis für einen gesperrten oder freigegebenen Schrank mit Front (gleicher Weg wie beim Leser, `snap.readOnly`).

*Leistung* (Aufgabe 7, `scripts/make-large.ts` mit 2000 Seiten × 40 Symbolen und 4 Schienen; Node ohne Bildschirm, gleicher Rechner; Mediane aus 7 Läufen in ms; Messskript nicht im Repo):

| | kalt | Hinweise | `byDevice` | Symbolverzeichnis | Stückliste |
|---|---|---|---|---|---|
| vorher, Lauf 1 | 568 | 566 | 28 | 16 | 81 |
| vorher, Lauf 2 | 569 | 585 | 30 | 15 | 78 |
| nachher, Lauf 1 | 572 | 588 | 31 | 13 | 80 |
| nachher, Lauf 2 | 571 | 576 | 32 | 15 | 82 |
| nach dem Pfad im Massstab | 573 | 572 | 31 | 13 | 80 |

`scripts/measure-steps.ts` (Summe der Mediane je Verschiebung): vorher 11,7 ms, nachher 12,4 ms, nach dem Pfad im Massstab 12,0 ms (Auswertung 3,8, Hinweise 3,8 ms). Alle Unterschiede in der Streuung; nicht langsamer. `EXTRACT_VERSION` unverändert (9). Nicht gemessen: Verschieben im Browser auf einer Front-Seite, Projekte mit vielen Front-Seiten, PDF mit vielen Front-Blättern.

*Ungeprüft*

Normfragen: «Bohrung 22,5 mm» (Angabe des Auftraggebers), Kennbuchstaben der Ansichten, Masse der Betätigungen. Verhalten älterer Programmstände nur aus dem Code abgeleitet, nicht mit einem laufenden alten Stand erprobt. Keine Sichtprüfung des gedruckten PDF und keine durch den Auftraggeber. Docker und Compose wurden mit diesem Stand **nicht** ausgeführt (hier nicht installiert).

*Testergebnis Stufe 1 Front, 16.12.2026, nach dem Zusammenführen mit `main`* (nacheinander gelaufen): `npm run build` erfolgreich, `npm run check` ohne Befund, Vitest (`npx vitest run --maxWorkers=2`) 1488/1488 in 87 Dateien, nichts übersprungen; der Backup-Test **lief** (PostgreSQL-18-Client-Programme in `~/.cache/pg-client`). Playwright (`npm run test:e2e`, mit Build) 114/114. Docker und Compose nicht ausgeführt.

**Offen über alle Phasen:** Compose, Images und nginx einmal mit `deploy/check-compose.sh` geprüft (F-11); Proxy-Beispiele, TLS und Anmeldung über OIDC im Container nie ausgeführt. Keine unabhängige Code- oder Sicherheitsprüfung. QElectroTech-Import nie mit der ganzen echten Sammlung (nur einzelne Elemente gelesen, F-05 Nachtrag), Loxone nicht gegengeprüft, KNX ungeprüft (F-06), Symbole fachlich ungeprüft, Schriftfeld und Klemmenplan nicht gegen Normen geprüft (F-04). authentik nur gegen einen Testanbieter. F-10 und die Bestätigung von F-13, F-14 stehen aus. Nicht gebaut: grafischer Vorlageneditor, automatische Adernummern, Beschriftungsstreifen, Gesamt-Stückliste, Verschieben einzelner Formen im Symboleditor, Bibliotheken für Makros über Projekte hinweg.

### Abnahmekriterien und ihr Nachweis

| Kriterium | Nachweis | Ergebnis |
|---|---|---|
| Beispielprojekt, 2 Schränke, Querverweise, Klemmenleisten, KNX und Loxone | `shared/test/acceptance.test.ts`, `example.test.ts`, Import in `server/test/demo.test.ts` | erfüllt; KNX und Loxone ungeprüft |
| Zwei Browser ohne Datenverlust, auch nach Offline | `e2e/phase1.spec.ts`, `phase8.spec.ts`, Zufallstest `shared/test/random.test.ts` (40 Startwerte) | erfüllt |
| Leser kann nichts ändern | `server/test/collab.test.ts` (manipulierter Client), `matrix.test.ts` (jede Route, jede Rolle) | erfüllt |
| Manuelle Werte überleben Neunummerierung, Sync, Export und Import | `random.test.ts`, `shared/test/refs.test.ts`, `e2e/phase3.spec.ts` | erfüllt |
| Schrank-PDF allein verständlich | `shared/test/documentation.test.ts`, `e2e/phase5.spec.ts` | automatisch geprüft; **deine Sichtprüfung fehlt** |
| Umbenennen aktualisiert alles | `shared/test/acceptance.test.ts` | erfüllt |

### Risiken

| Risiko | Umgang |
|---|---|
| Orthogonales Verdrahten mit stabilen Verbindungen ist aufwendig | Früh in Phase 2, zuerst einfache Regeln, kein Autorouter |
| Fehlende Atomarität zwischen Dokumenten | Regeln 5.4, Zufallstests mit verzögerten Teilupdates |
| Kosten der Auswertung bei grossen Projekten | Seitenauszüge, nur geänderte Seiten neu berechnen |
| Alte Clients mit Offline-Daten | 6.6, ergänzende Schemaänderungen bevorzugt |
| Normkonformität nicht von mir prüfbar | Fachprüfung, Status `ungeprüft` |

---

## 13. Offene Fragen

**Beantwortet am 30.11.2026**

- **F-01:** vorläufig proprietär, alle Rechte vorbehalten.
- **F-02:** 20 gleichzeitige Benutzer. Mehr Seiten und Schränke als vorgeschlagen: Auslegung auf **50 Schränke und 2000 Seiten** je Projekt. Das sind Auslegungswerte, keine Sperren.
- **F-13, F-14: vorläufig gemäss Vorschlag** umgesetzt («Mach weiter»), noch nicht einzeln bestätigt. Beide sind ohne Datenverlust änderbar.

- **F-12 (30.11.2026):** Freigaben sperren die Seiten **und die Betriebsmittel** (Schrankdokument) des Schranks; die Revision selbst ist unveränderlich. Die eigene Arbeit darf man freigeben.
- **F-17, teilweise (30.11.2026):** OIDC-Anbieter ist **authentik**. Zur Gruppenzuordnung keine Antwort. Umgesetzt ist die strengste Variante: Anmeldung nur für Konten, die ein Admin angelegt hat; keine Rollen aus Gruppen. Am 30.11.2026 bestätigt: Es bleibt dabei, Gruppen vergeben keine Rollen.

**Sicherheitsprüfung vom 01.12.2026 (Lesen von Server, Anmeldung, Rechten, Importen, PDF, Auslieferung; kein Angriffstest, kein Docker)** — keine kritische Lücke, `npm audit` ohne Befund. Offen, alle klein:

- **S-01 HSTS:** `deploy/nginx.conf` setzt keinen `Strict-Transport-Security`. TLS endet laut `docs/betrieb.md` im vorgelagerten Proxy; dort muss der Header gesetzt werden. In die Betriebsanleitung schreiben.
- **S-02 Sperre als Störung:** 8 Fehlversuche sperren ein Konto 5 Minuten, auch durch Dritte, die nur die Adresse kennen. Bewusste Abwägung, durch die IP-Begrenzung gedämpft. Entscheid des Auftraggebers offen.
- **S-03 Sitzungen:** Abgelaufene Einträge der Tabelle `session` werden nur beim Prüfen ignoriert, nicht gelöscht. Aufräumen nachziehen.
- **S-04 Kontenabfrage:** Ein Projekt-Admin erfährt beim Hinzufügen eines Mitglieds, ob die Adresse ein Konto hat (`user-not-found`). Im geschlossenen Werkzeug vertretbar.
- **S-05 Kopfzeilen:** `Permissions-Policy` und `Cross-Origin-Opener-Policy` fehlen (Härtung).
- **S-06 OIDC `trustEmail`:** Die Verknüpfung über die E-Mail ist nur sicher, wenn der Anbieter Adressen prüft. `docs/anmeldung-authentik.md` soll das ausdrücklich sagen.
- **Nicht geprüft:** Last und Dauerbetrieb, Docker und Compose, Angriffstest gegen einen laufenden Server.

**Vor Phase 1 nötig**

| Nr. | Frage | Mein Vorschlag |
|---|---|---|
| F-01 | Unter welcher Lizenz steht Voltaro (proprietär, Open Source)? Wird es weitergegeben oder nur intern genutzt? | Vorläufig proprietär, «alle Rechte vorbehalten» |
| F-02 | Grössenordnung: gleichzeitige Benutzer, Seiten und Schränke je Projekt? | Auslegung auf 20 Benutzer, 300 Seiten, 10 Schränke je Projekt |
| F-11 | Docker fehlt hier. Wo soll ich Compose prüfen: Docker hier bereitstellen, Test durch dich oder eine CI? | **Erledigt:** Test durch dich mit `deploy/check-compose.sh`, gemeldet am 30.11.2026, alle Punkte in Ordnung. Programmstand nicht festgehalten. |
| F-13 | Konten nur durch Admins? Mindestlänge für Passwörter, zweiter Faktor für lokale Konten? | Nur Admins, mindestens 12 Zeichen, kein zweiter Faktor (über OIDC möglich) |
| F-14 | Lokale Kopien in IndexedDB sind unverschlüsselt. Nach Rechteentzug bleibt auf dem Gerät, was dort schon liegt. Akzeptabel? | Ja, Daten beim Abmelden löschen, Offline-Nutzung je Projekt abschaltbar |

- **F-07, Pfade (30.11.2026):** auch A4 mit bis zu 10 Pfaden, konfigurierbar je Projekt und je Schrank. Details in 7.1.

- **A4 auf A3-Fläche (01.12.2026):** Abweichung von 7.1: `SHEETS` für A4 quer und A4 hoch entsprechen A3 quer bzw. A3 hoch, `PAPER` hält das echte Papier, `printScale` den Faktor (≈ 0,707). Der PDF-Export verkleinert (eigene Aufgabe). Bestehende A4-Seiten behalten Koordinaten; Spalten werden breiter, Zeilen höher, Querverweise (Pfad) können sich ändern, gewollt. Keine Schemaänderung. Siehe `docs/superpowers/specs/2026-12-01-a4-massstab-design.md`.
  - Stand: Der PDF-Export ist umgesetzt (Blatt = `PAPER`, Inhalt mit `printScale`, kleineres der beiden Verhältnisse). Das Kontrollmass wird in Zeichenmassen durch `printScale` geteilt und misst auf dem Papier 100 mm. Die Vorgabe «A4 hoch» der Legenden (`Lists.tsx`, Zeile 66) ist ein Zeichenmass: die Legende wird auf A3-hoher Fläche gezeichnet.
  - Offen: Kleine Schrift (Zeichenhöhe 2,5 mm) druckt bei 71 % rund 1,8 mm. Auf einem echten Ausdruck prüfen, Lesbarkeit nach EN 61082 (Auftraggeber).
- **F-03 (30.11.2026):** Kennbuchstaben nach **IEC 81346-2:2019**, je Projekt änderbar. Die Startbelegung der Grundbibliothek wurde am 30.11.2026 vom Auftraggeber bestätigt.
- **Nummerierung (30.11.2026):** Standardschema **Seite und Pfad**, Format `-12Q3` (Seite 12, Kennbuchstabe Q, Pfad 3). Je Projekt und Schrank konfigurierbar, Umsetzung in Phase 3. 
- **Subnummerierung (30.11.2026):** Liegen mehrere Betriebsmittel mit gleichem Kennbuchstaben im selben Pfad, erhalten die weiteren einen Zusatz: `-12S3`, `-12S3.1`, `-12S3.2`.
  - Vorhandene Kennzeichen verschieben sich beim Hinzufügen nicht. Neu vergeben wird nur der nächste freie Zusatz.
  - Eine Neunummerierung mit Vorschau ordnet von oben nach unten, dann von links nach rechts. Fixierte Werte bleiben und werden übersprungen.
  - Mehrere Kontakte **desselben** Betriebsmittels teilen sich dessen Kennzeichen und unterscheiden sich durch die Anschlüsse (13/14, 23/24). Massgebend für Seite und Pfad ist die Hauptdarstellung (z. B. die Spule).
- **Querverweise (30.11.2026):** `4.3` innerhalb des Schranks, `+S2/4.3` in einen anderen Schrank. Gehört die Zielseite zu einer anderen Anlage, wird deren Kennzeichen vorangestellt (`=A2+S2/4.3`) [Vorschlag].
- **F-04, teilweise (30.11.2026):** Zugang zu Normen ist vorhanden. Normtexte, Tabellen und Grafiken kommen trotzdem nicht ins Repo, weil der Zugang kein Recht zur Weitergabe belegt.

- **F-05 (30.11.2026):** QElectroTech-Symbole werden **beim Setup automatisch** aus dem offiziellen Repo geladen. Im Voltaro-Repo und in den Images liegt nichts davon. Die Klausel zum maschinellen Lernen ist rechtlich noch nicht eingeschätzt.
- **F-05, Nachtrag (01.12.2026):** Der Auftraggeber erlaubt, einzelne Elemente der Sammlung zum Entwickeln und Prüfen des Importers zu lesen, nur ausserhalb des Repos; die Nutzung seiner Sitzungen zum Training ist nach seiner Angabe ausgeschaltet. Symbole kommen weiterhin nicht ins Repo, Tests verwenden selbst geschriebene Dateien. Gelesen am 01.12.2026 (Stand `661f5e9`), zwei Frontansichten: `10_electric/20_manufacturers_articles/wago/02_front/0750_io_750_xtr/010_pfc/wago_0750-8202-0040-0000.elmt` und `10_electric/20_manufacturers_articles/wago/zz_discontinued/02_front/0750_io_750/010_pfc/wago_0750-8202-0000-0000.elmt`. Dafür wurde das Archiv des festgehaltenen Stands ausserhalb des Repos heruntergeladen und nach Dateiname und Inhalt nach diesen Elementen durchsucht. Textzeilen und Füllarten gaben die Suchskripte nur für diese zwei Dateien aus. Eine beim ersten Suchlauf zwischengespeicherte Treffer-Datei wurde ungeöffnet gelöscht; welches Element es war (möglicherweise eines der beiden), ist nicht festgehalten.
- **Symbolergänzung (02.12.2026):** Die Grundbibliothek soll möglichst vollständig werden. Vorlagen sind drei PDFs des Auftraggebers (EPLAN IEC_symbol, Siemens «Graphische Symbole» 20002, «Schaltzeichen») und Bilder aus seinen Schulungsunterlagen. Die EPLAN-Bibliothek ist geschützt; sie dient nur als Liste der Symbolarten, es wird keine Geometrie übernommen. Alle Symbole bleiben eigene Zeichnungen mit `ungeprüft`. Paket 1: LS, FI und FI/LS nach Schweizer Schema-Darstellung; der N-Pol schaltet über die Wirklinie mit (vorher getrennter Handtrenner).
- **Kennbuchstaben der Symbolergänzung (02.12.2026):** Auftraggeber: «nimm die aktuelle Norm», also IEC 81346-2:2019 wie F-03. Positionsschalter B; Not-Halt, Schlüssel- und Drehschalter bzw. -taster S. Die Zuordnung ist nach Kenntnis gesetzt und nicht am Normtext geprüft (F-04). Paket 2: Vorlage nur für den Schlüsselschalter (Schloss); die übrigen Formen sind gebräuchliche Darstellung, ungeprüft. Auf Wunsch des Auftraggebers nicht aufgenommen: Sicherungstrenner, Hauptkontakte 1-polig, Magnetventil, Magnetbremse, Trennschalter (wie Hauptschalter) und Leistungsschalter (wie Motorschutzschalter).
- **Symbolergänzung Paket 3 (02.12.2026):** weitere Kontaktarten ohne Vorlagenbilder, gebräuchliche Darstellung, ungeprüft. Sensorschalter B, Thermokontakt F, übrige Kontakte K (IEC 81346-2:2019, nach Kenntnis). Verzögerte Wechsler 15/16/18 nach der Zählweise der bestehenden verzögerten Kontakte.
- **Schulunterlagen als Formvorlage (02.12.2026):** Der Auftraggeber zeigte Fotos aus seinen Unterlagen (MEZ-Karte «Schemasymbole», Tabellenbuch «Schaltzeichen» nach DIN EN 60617, Übungsschema der TBZ). Sie dienen nur als Vorlage für die Form; gezeichnet wird selbst, Fotos und Seiten kommen nicht ins Repo. Weicht das TBZ-Schema vom Tabellenbuch ab, gilt das TBZ-Schema (Schwimmer, Überlastrelais-Kontakt). Bewusst unverändert: Überlastrelais-Hauptstrom (Höcker rechts, Kasten) und Schütz-Hauptkontakte mit Halbkreis.
- **F-06 (30.11.2026):** Loxone: alle aktuellen Geräte gewünscht. KNX: vorerst nur die Spannungsversorgung, weitere nach Bedarf. Namen nur beschreibend, ohne Logos.

**Vor Phase 2 nötig**

| Nr. | Frage | Mein Vorschlag |
|---|---|---|
| F-04 | Normenzugang ist vorhanden. Offen: Wer prüft die Symbole fachlich? Gelten Schweizer Vorgaben (NIN)? | Eigene Zeichnungen als `ungeprüft`, Prüfung durch euch |
| F-07 | Pfade sind entschieden (siehe oben und 7.1). Offen: Raster 2,5 mm? | 2,5 mm |
| F-08 | Aderfarben und Querschnitte als Vorgabe? Farbkürzel IEC 60757? | **Beantwortet am 01.12.2026**, siehe unten |
| F-09 | Welche Schrift darf eingebettet werden? | Liberation Sans (SIL OFL 1.1) |

**Später nötig**

| Nr. | Frage | Vor Phase |
|---|---|---|
| F-12 | Genügt bei Freigaben die Regel aus 6.5 (Revision unveränderlich, Seiten gesperrt, Abweichung angezeigt)? Oder sollen auch Betriebsmittel des Schranks im Projekt gesperrt sein? Darf man die eigene Arbeit freigeben? | 7 |
| F-15 | Schriftfeld: Gibt es eine Hausvorlage oder ein Logo? | 5 |
| F-16 | Brauchen freigegebene PDF eine digitale Signatur oder PDF/A? Nicht im Auftrag, beeinflusst aber die PDF-Technik. | 5 |
| F-10 | Welcher Reverse Proxy, welche Domain, läuft die App unter einem Unterpfad? | 1 (Doku), spätestens 8 |
| F-17 | Welcher OIDC-Anbieter, sollen Gruppen auf Rollen abgebildet werden? | 7 |

---

**Beantwortet am 01.12.2026**

- **F-08, Aderfarben:** Es gelten die **eigenen Kürzel des Auftraggebers** (BR, SW, GR, HBL, GNGE, RT, DBL, WS-DBL, WS-RT, OR, WS, VI), nicht IEC 60757. Die Farben stehen in einer **Tabelle je Projekt** mit der Vorlage des Auftraggebers statt leerer Vorgaben; Potenziale und Leitungen verweisen darauf, die Farbe vererbt sich durch durchgehende Pole (Abschnitt 7.2). Querschnitte sind nicht Teil davon und bleiben ein Feld je Leitung. **Die Nutzungstexte der Vorlage sind gegen keine Norm geprüft.**
- **F-18, Leiter je Anschluss:** höchstens zwei je Geräteanschluss und je Klemmenseite (Reihenklemmen liessen typabhängig mehr zu; Grenze 2 als Standard). Schienen unbegrenzt, Abzweige auf Leitungen erlaubt und ohne Hinweis. Vorgabe des Auftraggebers mit Verweis auf die NIN; **Wortlaut nicht geprüft**.
- **Loxone:** Link-Anschlüsse heissen `BU` und `WH`; Relay Extension mit einfacher Versorgung nach Datenblatt; Tree Extension mit je einem Tree-Ast links und rechts.
- **Loxone-Anschlusslage (Auftraggeber, 02.12.2026):** Anschlüsse dürfen Seite und Lage wechseln, damit jedes Gerät wie im Muster aussieht; die Namen bleiben (`BU`/`WH` statt `LINK+`/`LINK-`). Geräte ohne Vorlage im Muster nach denselben Regeln (Extensions: Bus und Ein- und Ausgänge oben, Versorgung und Link unten; übrige: Versorgung, Link und Tree oben, Ausgänge unten). Symbolversion 3; gesetzte Symbole (Version 2) behalten ihre Lage. Beim Umstellen auf Version 3 sind die Leitungen an geänderten Anschlüssen neu zu ziehen (kein automatisches Umhängen). Kennungen bleiben beim selben Anschluss wie in Version 2, auch bei doppelten Namen. Ausnahmen von der Regel «Versorgung und Link oben»: Extensions haben Power und Link unten wie im Muster; Wallbox und Energiezähler behalten den Netzanschluss oben, der Intercom Tree und Versorgung oben, die Netzwerkadern unten.
- **Symbolfarbe (Auftraggeber, 02.12.2026):** Formen eines Symbols dürfen eine Farbe `#rrggbb` tragen (Balken der Loxone-Gruppen). Behandelt als Schemaänderung: Schemaversion 9, Migration 8→9 ohne Umformung, Testdatei `fixtures/v8.voltaro`. `MIN_CLIENT_SCHEMA` bleibt 6: ältere Programmstände verwerfen das Feld beim Lesen und zeichnen schwarz. Kopiert ein älterer Programmstand ein Loxone-Symbol der Version 3 in ein anderes Projekt, friert er es dort ohne Farbe ein (Balken schwarz); Anschlüsse und Geometrie bleiben sonst gleich.
- **Loxone-Darstellung und Kanalzuordnung (Auftraggeber, 02.12.2026):** Entwurf `docs/superpowers/specs/2026-12-02-loxone-kanaele-design.md`. Das Muster `docs/superpowers/specs/2026-11-30-loxone-muster.svg` (angenommen am 30.11.2026) gilt für alle Loxone-Symbole: gestrichelter Rahmen, Anschlussgruppen mit farbigem Balken (grün Versorgung und Digitaleingänge, blau Link, rot Relais, grau Analog, schwarz Bus) und Gruppenname, Pfeilschild mit der Funktion, Kennzeichen links oben, Name darunter, Schliesser-Zeichen zwischen `Qn.1` und `Qn.2`; Masse 1:1 im 5-mm-Raster (`device-box.ts`, Gruppen als Daten in `vendor-loxone.ts`); Abweichung vom Muster (Auftraggeber, 02.12.2026): alle Kästen einheitlich 40 mm hoch statt 32,5 mm ohne Schliesser-Zeichen, damit Geräte nebeneinander bündig stehen (Loxone-Symbole Version 5). Kanalzuordnung nach Weg A: Der **Kanalkontakt** (`basis:kanalkontakt`) ist eine weitere Darstellung des Geräts; die Wahl im Feld «Kanal» setzt die Anschlussnamen 1 und 2 von Hand (`setChannel`), «Kein Kanal» entfernt sie wieder (`clearChannel`). Spiegel am Gerät und Rückverweis am Kontakt wie bei Spule und Kontakt; doppelt belegte Kanäle meldet `contact-duplicate`, auch gegen einen gewöhnlichen Kontakt mit den Namen des Kanals. Kanalträger sind alle `loxone:`- und `dmx4all:`-Kästen (`isChannelCarrier`, Funktion Spule aus der Kennung): keine Schemaänderung, `EXTRACT_VERSION` bleibt. Kanäle leitet `channels.ts` aus den Anschlussnamen ab. **Loxone:** `Qn.1`/`Qn.2` Relais, `In` Digitaleingang, `AIn` (bzw. `AIn +`/`-`) Analogeingang, `AQn` Analogausgang bzw. Dimmerkanal an der Dimmer Extension, `Dim n` Dimmer; RGBW-Dimmer und Multi Extension Air je Farbklemme R, G, B, W ein Dimmerkanal. **DMX4ALL:** Relaisklemmen `n.1`/`n.2` als «Relais n», `INn` Eingänge, `ANALOGn` und die Ausgänge der 0-10-V-Schnittstellen Analogausgänge, an LED-Dimmern `OUTn` (auch `OUTn+`/`-`), `LEDn`, `PWMn` und die Farbklemmen Dimmerkanäle, DMX-Gruppen mit eigenem Vorsatz an Splittern, Mergern und Playern (`IN`, `THRU`, `OUT1`, `DMX1`, `DMX OUT`) DMX-Kanäle, mit `DMX+` auf Anschluss 1 und `DMX-` auf Anschluss 2; Farbkanäle in der Reihenfolge R, G, B, W. **Eigene Wahl, nicht gegengeprüft:** Nano-Kanäle (Nano IO Air Q1 = `L'.1`/`L'.2`, Q2 = `L''.1`/`L''.2`; Nano 2 Relay Tree UP/DOWN mit `COMMON`; Nano Relay Air `Load`; Nano DI Tree I1 bis I6 an den Klemmen 1 bis 6), die Bezeichnung «Relais n» und die Zuordnung der Gruppen-GND bei DMX4ALL. **Offen:** Beim Wechsler des DMX-Relais 2 nimmt der Kanal die Klemmen `n.1`/`n.2`; welche zwei Klemmen der Schliesser sind, ist am Datenblatt zu prüfen. Keine Kanäle: Haupt-DMX (auch Ein- und Ausgang des DMX-LED-Dimmers 16xRGB und die Anschlussdose TwinPOE) und Versorgung, Pixel-, Servo-, Schrittmotor- und Busanschlüsse, Ausgänge von DMX-Universal-Demux und DMX-DSI/DALI 8, die Loxone DMX Extension (DMX-Adressen liegen nicht an Klemmen) und Leuchten mit RGBW-Eingängen. **DMX4ALL-Aussehen:** einfache Variante ohne Muster (`bars` in `device-box.ts`): dieselben Balken und Farben, Gruppennamen nur oben und unten zwischen Anschluss- und Gerätenamen (zu lange verkleinert oder weggelassen), seitliche Gruppen nur als Balken, kein Pfeilschild, durchgezogener Rahmen, keine Schliesser-Zeichen und Klemmenkreise. Anschlüsse, Kennungen, Lage und Kennzeichen wie in Version 1; Symbolversion 2, weil sich die Zeichnung ändert. **Abweichungen vom Entwurf:** Der Spiegel steht bei Kanalträgern links vom Kasten unter dem Kennzeichen (bei [-1,5; 11] mm läge er im Kasten) und folgt einer Drehung nicht; gleiche Spiegelzeilen werden zusammengefasst, leere Namen weggelassen. Das Beispielprojekt (Schema 9, Loxone-Symbole Version 5) zeigt Relaisausgang Q1 des Miniserver Compact als Kanalkontakt im Strompfad einer Leuchte auf der Seite «Steuerung».
- **Kanalwahl am Kontakt (Auftraggeber, 02.12.2026):** Entwurf `docs/superpowers/specs/2026-12-02-kanalwahl-design.md`, ergänzt die Kanalzuordnung (Weg A). Das Feld «Kanal» steht ausser am Kanalkontakt auch an Schliesser, Öffner und Wechsler, die einem Gerät mit Kanälen zugeordnet sind; die Wahl setzt die Anschlussnamen von Hand (`setChannel`), «Kein Kanal» gibt die automatische Nummer zurück. Schliesser nehmen Relaiskanäle und Digitalausgänge mit zwei Klemmen, Öffner und Wechsler nur **Wechslerkanäle** (gemeinsam/Öffner/Schliesser); ein Öffner an einem reinen Schliesser-Relais (Loxone) ist gesperrt. Neu Kanalträger: **Siemens LOGO!** (Relais `Qn.1`/`Qn.2`, Digitalausgänge `Qn`, Eingänge `In`; Analog nicht) und **WAGO 750** (Eingänge `DI n`, Ausgänge `DO n`, potentialfreie `DO n.1`/`DO n.2`, Relais `n3`/`n4` als «Relais n», Wechsler `n1`/`n2`/`n4`). Neue Kanalart Digitalausgang. Waveshare bleibt ohne Kanäle, bis die Klemmen am Gerät geprüft sind; ebenso Shelly, Eastron und übrige. Die Doppelprüfung vergleicht gewählte Kanäle: Ein Schliesser und ein Öffner auf demselben Wechslerkanal sind ein Doppel (dafür gibt es den Wechsler). Keine Schemaänderung; die Funktion «Spule» der neuen Träger wirkt nur auf Spiegel und Reihenfolge, nicht auf den Seitenauszug, `EXTRACT_VERSION` bleibt.
- **Netzteile und Zähler:** ein Symbol je Weidmüller-Typ; Klemmen des SDM630 heissen 1 bis 8. Ohne Datenblatt und darum nicht enthalten: PRO MAX 240W 24V 10A, PRO TOP3 240W 24V 10A (ohne CO). Zu bestätigen: Artikelnummer 2589000000 des PRO TOP1 72W 24V 3A F (so im Blatt, fällt aus der Reihe der übrigen F-Typen).
- **Switches und Überspannungsableiter:** Grundbibliothek ergänzt um Switch 5 und 8 Ports (Kategorie Netzwerk, Kennbuchstabe K) und Überspannungsableiter 1P+N sowie 1P+N und 3P+N mit Meldekontakt (F); eigene Zeichnung, ungeprüft. Entwurf `docs/superpowers/specs/2026-12-01-neutrale-bauteile-design.md`. Ergänzt um 1P und 3P, je mit und ohne Meldekontakt.
- **Schutzorgane** (Auftraggeber, 01.12.2026): Neutralleitertrenner von Hand, nicht mitschaltend; Sicherungsgruppe als ein Betriebsmittel aus drei LS; Neutralleiter N/N2. Darstellung und Anschlussnummern 1 bis 6 der Gruppe fachlich ungeprüft. Offen: LS mit mitschaltendem Neutralleiter.
- **Blattformat je Projekt** (Auftraggeber, 08.12.2026): Entwurf `docs/superpowers/specs/2026-12-08-blattformat-design.md`. Neue Projekteinstellung `sheetFormat` (A3 quer oder A4 quer, «Je Seite wählbar» = wie bisher). Ist sie gesetzt, gilt sie für alle Seiten und alle erzeugten Blätter (Deckblatt, Verzeichnisse, Listen, Klemmenplan), die Wahl je Seite entfällt. Die Einstellung besitzt das Format: `readIndex` leitet das geltende Format der Seite ab (`format`), das gespeicherte bleibt (`storedFormat`) und nichts wird umgeschrieben; zurück auf «Je Seite wählbar» stellt den alten Zustand her. A4 bleibt auf A3-Fläche mit rund 71 % (Entscheid vom 01.12.2026). Keine Schemaänderung, `MIN_CLIENT_SCHEMA` bleibt; ältere Programmstände übergehen die Einstellung (gleiche Zeichenfläche, anderer Druckmassstab). **Eigene Entscheide, zu bestätigen:** Ohne Einstellung bleibt alles wie bisher, auch in neuen Projekten. Eine als A4 hoch gespeicherte Seite bleibt A4 hoch (andere Zeichenfläche, ihr unterer Teil läge sonst ausserhalb des Blatts) und bietet «Auf Projektformat umstellen». Legenden: Querformat folgt dem Projekt, A4 hoch bleibt wählbar. A4 hoch als Projektformat ist nicht Teil (Auftraggeber).
- **Grössere Schrift der Gerätekästen** (Auftraggeber, 08.12.2026, Variante A): Entwurf `docs/superpowers/specs/2026-12-08-schriftgroesse-design.md`. Gewünscht waren rund 25 % grössere WAGO-, Loxone-, LOGO!- und Waveshare-Symbole; alles um 25 % zu vergrössern ergäbe 6,25 mm Anschlussabstand ausserhalb des 2,5-mm-Rasters, darum wächst nur die Schrift: Anschlussnamen 1,4 → 1,75 mm (5 Zeichen 1,5 mm, längere bis 1,2 mm, höchstens 4,6 mm breit), Gerätename im einfachen Kasten bis 2,25 mm, wo Platz ist, Loxone-Gerätename 2,1 mm, Gruppennamen nach Muster bis 2,5 mm. Kein Anschluss und kein Rahmen ändert sich (`lettering.test.ts` gegen `fixtures/boxes-before-lettering.json`). Neue Symbolversionen (Loxone 6, DMX4ALL 5, WAGO-Schemasymbole, Siemens, Waveshare, Netzteile, Zähler, KNX 4); gesetzte Symbole bleiben. **Eigene Entscheide, zu bestätigen:** DMX4ALL, Netzteile, Zähler und KNX ziehen mit (gleicher Kasten); Pfeilschild der Loxone-Kästen und WAGO-Fronten bleiben; Gruppennamen im einfachen Kasten bleiben 2 mm. Das Beispielprojekt ist nicht neu erzeugt und zeigt weiter Loxone Version 5.
- **Disposition und Front** (Auftraggeber, 15.12.2026): Entwurf `docs/superpowers/specs/2026-12-15-disposition-front-design.md`, freigegeben. **Weg A:** zwei neue Seitenarten `front` und `layout` je Schrank, die Geräte sind Darstellungen derselben Betriebsmittel wie im Stromlaufplan (Abschnitt 7). Zwei Stufen, je einzeln abzunehmen: 1. Front, 2. Disposition mit Tragschienen. Das Aussehen der Reihengeräte richtet sich nach dem **Artikel** (Stufe 2). **Massstab je Seite** 1:1, 1:2, 1:5 oder 1:10, Vorgabe 1:5; Masse in der Zeichnung sind echte Millimeter, das PDF druckt den Massstab im Schriftfeld. Bei A4 kommt der Faktor der A4-Verkleinerung dazu und das Schriftfeld nennt den Gesamtmassstab; die Rechnung wird bei der Umsetzung festgelegt und an einem Beispiel gezeigt. **Front 22 mm:** Bohrung 22,5 mm; die Masse der Betätigungen (Wulst, Pilz, Schlüssel) sind geschätzt und selbst gezeichnet, alle Symbole `unverified`, Quelle «eigene Zeichnung». **Die Angabe «Bohrung 22,5 mm» (Industriestandard) ist nicht gegen eine Norm geprüft**; sie stammt vom Auftraggeber. **Eigene Entscheide, zu bestätigen:** Namen `panel`, `mountingRail`, `cutout` und `external`, Seitenarten `layout` und `front` (in der Oberfläche «Tragschiene»; `rail` bleibt die Potenzialschiene); Zuordnung über den Artikel als Vorschlag mit Platzhalterkästchen statt Pflicht; «nicht eingebaut» als Hinweis, nicht als Fehler; Teilungseinheit 17,5 mm, Hutschiene nur 35 mm; PDF-Teile `layouts` und `fronts` getrennt abschaltbar; auf `front` und `layout` stehen nur Ansichtssymbole, Texte, Formen und Bilder; ein Gerät steht je Seite höchstens einmal, auf Disposition und Front gleichzeitig ist erlaubt; Angaben und Beschriftungsschild (`label`) gehören dem Betriebsmittel; ein auf einer Disposition neu angelegtes Gerät gehört dem Schrank der Seite; beim Verschieben der Tragschiene folgen die Geräte, beim Kürzen bleiben sie und werden als überstehend angezeigt, Überlappungen werden nur angezeigt; Platzhalterkästchen zählen mit ihrer Breite in TE. **Offen:** Starterliste der Artikel für Stufe 2 (Hersteller und Artikel; ohne Vorgabe beginnt Stufe 2 mit Platzhalterkästchen und den vorhandenen WAGO-Fronten). Beschriftungsschild nur als Text oder mit Schildformat (Vorschlag: Text, Format später). Mehrere Fronten bzw. Dispositionen je Schrank (Vorschlag: ja). **Ältere Programmstände und Frontseiten** (aus dem Code abgeleitet, nicht mit einem laufenden alten Stand erprobt): Eine Seite der Art `front` besteht dort die Prüfung der Seitenart nicht (`readEntities`), sie fehlt im Baum, und die Prüfungen melden «Seite mit ungültigen Daten». Die Daten bleiben erhalten. Weil ein alter Stand die Seite nicht mitzählt, kann er für eine neue Seite desselben Schranks dieselbe Seitennummer vorschlagen. **Offen, Entscheid des Auftraggebers:** (a) so hinnehmen, `MIN_CLIENT_SCHEMA` bleibt 6, oder (b) als brechende Änderung behandeln (getrennte Namen der lokalen Speicher, dann `MIN_CLIENT_SCHEMA` erhöhen). Bis zum Entscheid wird nach (a) gebaut.
- **Kontakte an WAGO-Modulen** (Auftraggeber, 16.12.2026): (1) Ein Schliesser wählt auch einen Ausgang mit nur einer Klemme (Art `output`, WAGO und Siemens LOGO!): Klemme oben, unten leer. Vorher passte kein Kanal, der Kontakt behielt 13/14. (2) Ist ein WAGO-Modul nur als Front gezeichnet, liefert die Front die Kanäle des Schemasymbols und trägt den Kontaktspiegel, die Kontakte verweisen auf sie. Das ist eine Ausnahme von «die Front trägt keine Querverweise» (Stufe 1 Front). Mit Modulsymbol im Plan bleibt alles wie bisher. Bereits gesetzte Kontakte mit 13/14 bleiben, bis ein Kanal gewählt wird. **Eigene Entscheide, zu bestätigen:** je Kontakt zwei Zeilen (Klemme, Verweis) unter der Zeile der Beschriftung; passt das nicht in die Modulbreite (Massstab ab 1:2), eine senkrechte Zeile je Kontakt untereinander; bei 1:10 kann sie das Nachbarmodul berühren. **Offen:** Auf Front-Seiten stehen Kennzeichen und Beschriftung der WAGO-Fronten mittig über der linken Kante statt über dem Modul (`frontLabelShapes`, beobachtet, nicht geändert).
- **Front: Raster und Fluchten** (Auftraggeber, 16.12.2026): Auf Front-Seiten fluchtet ein gesetztes oder gezogenes Element mit den Mitten der Nachbarn (Geräte, Ausschnitte, Gehäuse), mit Hilfslinie; dazu ein wählbares Raster 2,5 / 5 / 10 / 25 / 50 mm. Nur Bedienung im Client, kein Feld im Modell, keine Schemaänderung. **Eigene Entscheide, zu bestätigen:** Vorgabe 10 mm (bisher 2,5 mm); Wahl je Browser, nicht je Seite oder Projekt; Fangbereich 6 Bildpunkte; das Fluchten hat Vorrang vor dem Raster und lässt sich nicht abschalten; Pfeiltasten gehen um eine Rasterweite; Einfügen rastet weiterhin auf 2,5 mm.
- **Front, Stufe 1: offen zur Abnahme (16.12.2026).** Nicht entschieden, vorläufig wie beschrieben gebaut (Protokoll in Abschnitt 12):
  1. **Ältere Programmstände** blenden Front-Seiten aus und melden «Seite mit ungültigen Daten» (siehe Eintrag «Disposition und Front»). Hinnehmbar, `MIN_CLIENT_SCHEMA` bleibt 6 (so gebaut), oder brechend (getrennte Namen der lokalen Speicher, dann `MIN_CLIENT_SCHEMA` erhöhen)?
  2. **Kennbuchstabe des Summers:** gebaut ist `H` nach Vorgabe des Plans. Nach IEC 81346-2:2019 gehören akustische Meldegeräte vermutlich zu `P` (`H` stammt aus DIN 40719). **Nicht geprüft**; Meldeleuchte `P`, Befehlsgeräte `S`.
  3. **Mehrfach auf Seiten derselben Art:** Der Satz im Entwurf («je Seitenart auf mehreren Seiten», zugleich «zwei Türen sind nicht gedacht») widerspricht sich. Durchgesetzt ist nur «höchstens einmal je Seite»; dasselbe Gerät auf zwei Fronten wird nicht abgewiesen. Gewünscht: so lassen, oder je Seitenart nur einmal je Projekt?
  4. **Bezugspunkt:** Die Lage eines Ausschnitts ist seine **Mitte** (wie der Ursprung einer 22,5-mm-Ansicht, damit Bohrung und Gerät im Raster deckungsgleich sind), die eines Gehäuses seine **linke obere Ecke**. Eigener Entscheid, zu bestätigen.
  5. **Kleine offene Punkte**, die ein Benutzer bemerkt: Liste «Bewusst offen» im Protokoll von Stufe 1 (Abschnitt 12). Zu entscheiden, welche vor Stufe 2 behoben werden.
- **WAGO-Front der Controller: Stufenlinie und Logo** (Auftraggeber, 15.12.2026): Stecker und Netzwerkbuchsen liegen im Handbuch (750-8202, Abschnitt 4.1.1 «Ansicht») in einem zurückliegenden Streifen; die Front zeichnet seine Kante als senkrechte Linie über die ganze Höhe (`FrontSpec.face`, nur PFC). **Ausnahme von «keine Herstellerlogos», ausdrücklich verlangt:** Die Fronten der Controller und Koppler (23, Version 3) tragen das WAGO-Logo in Grün, als gefüllte Umrisse der Buchstaben (`shared/src/wago-logo.ts`), nachgezeichnet nach der Vorlage `wago_0750-8211` der QElectroTech-Sammlung (Stand `661f5e9`, im Repo nur die abgeleitete Geometrie, keine `.elmt`-Datei). Das Logo ist eine Marke der WAGO GmbH & Co. KG; Lizenz der Vorlage: QElectroTech-Elementlizenz (Autor «plc-user», siehe `qelectrotech.org/wiki_new/doc/elements_license`), nicht geprüft. Module (Ein-/Ausgänge) tragen kein Logo, wie in der Vorlage. **Erhobene Front je Typ** (Auftraggeber, 16.12.2026; Version 6 der 23 PFC): nach der Abbildung «Ansicht» von 21 Handbüchern (alle PFC ausser 750-8302). PFC100: eine LED-Spalte SYS, RUN, I/O, MS, NS, USR, «µSD», ohne serielle Schnittstelle mit Adressschalter, ECO mit kleiner Einspeisung im Streifen. PFC200: U1 bis U6 (PROFIBUS-Typen: BF, DIA, U1 bis U4) und SYS, RUN, I/O, MS, NS, dazu U7 oder CAN; 8207/8217 mit Feldstärke-Balken, NET (8217: WDS) und Funkteil mit CON, SIM, ANT. **750-8302 (PFC300) nicht geprüft:** kein Handbuch erhalten, gezeichnet wie ein PFC200 mit RS485. Das Foto des Auftraggebers zeigt die Variante 750-8212/000-100 (LED «BT»); die Bibliothek führt den 750-8212 mit «U7» nach Handbuch. KNX-Koppler 750-849/889 unverändert einfach. Masse aus den Abbildungen geschätzt, nicht masshaltig. Die Einspeiseklemmen sind eingefärbt (24 V und «+» rot, 0 V und «-» blau, Erde gelb, Beschriftungsfeld orange), Farbtöne nach Augenmass. Nicht gezeichnet: PROFINET-Schild des 8215, senkrechte Buchsenbeschriftung LNK/ACT. Eigene Entscheide, zu bestätigen: Lage und Grösse (21 mm hoch, unter den Anzeigen), die Farbe `#008000` aus der Vorlage statt des Markengrüns, weisse Aussparungen (auf dunklem Grund sichtbar).
- **WAGO: Stecker als ein Anschluss, Beschriftung in Zeilen** (Auftraggeber, 10.12.2026): Entwurf `docs/superpowers/specs/2026-12-10-wago-design.md`. Die Schemasymbole schreiben Klemmennummer und Bezeichnung untereinander (Variante 1, je Zeile bis 1,75 mm; `deviceBox` mit `lines`), zeigen statt «Erde» das Schutzleiterzeichen, kürzen ETHERNET zu ETH und fassen jeden SUB-D-Stecker der Controller zu einem Anschluss zusammen (`X3 RS232/RS485` auf zwei Zeilen, `X4 CAN`, `X5 DP`). Alle 173 Schemasymbole Version 5, Fronten unverändert; Module behalten Rahmen und Anschlüsse, Controller sind 15 bzw. 17,5 mm hoch. Projekte behalten ihre eingefrorenen Symbole. **Eigene Entscheide, zu bestätigen:** auch CAN und PROFIBUS als ein Anschluss; der Anschluss heisst in Listen weiter `Erde` (ob Schutzleiter im Sinn der Norm, ist nicht geprüft); überlange Bezeichnungen auf zwei Zeilen.
- **Eingänge oben, Ausgänge unten** (Auftraggeber, 13.12.2026): Reine Eingangsmodule von WAGO (Gruppen DI und AI, 92 Module) und LOGO! (AM2, AM2 RTD) tragen im Schema alle Anschlüsse oben, reine Ausgangsmodule unten; Loxone bleibt. Speisung, Erde und Schirm liegen bei WAGO mit den Ein- bzw. Ausgängen auf derselben Seite, bei LOGO! steht die Versorgung wie bei allen Modulen oben (AM2 AQ unverändert). Reihenfolge, Kennungen und Rahmen bleiben; oben steht die Klemmennummer an der Oberkante, die Bezeichnung darunter. Neue Symbolversionen: WAGO-Eingangsmodule 6, AM2 und AM2 RTD 5; gesetzte Symbole bleiben. **Eigene Entscheide, zu bestätigen:** Module mit Ein- und Ausgängen bleiben unten (WAGO 750-404 Zähler, 750-1502 und 750-1506 mit 8DI 8DO); die Leistungsmessmodule 750-493 bis 750-495 gelten als Eingänge.
- **Verwendungszweck des Blocks oben** (Auftraggeber, 14.12.2026): Eigene Auswahl «Verwendungszweck steht» (unten als Vorgabe, oben) im Blockeditor (`placements.blockPurposeAt` an jedem Kästchen, `setBlockPurposeSide`). Schemaversion 14 (Migration ohne Umformung, Testdatei `fixtures/v13.voltaro`), `EXTRACT_VERSION` 9, `MIN_CLIENT_SCHEMA` bleibt. Kästchentexte lassen sich unter eigenem Schlüssel `boxPurpose` verschieben, damit sie nicht mit dem Blocktext wandern.
- **Zweck je Kästchen im Klemmenblock** (Auftraggeber, 14.12.2026): Jedes Kästchen hat einen eigenen Verwendungszweck (vorhandenes Feld `terminals.purpose`, Eingabe im Blockeditor), senkrecht über (Vorgabe) oder unter dem Kästchen (`placements.purposeAt`, gilt im Editor für den ganzen Block; eingefügte Kästchen übernehmen die Lage). Unter dem Block steht ohne eigenen Zweck der Leiste nur noch der aus Schutzorganen übernommene Zweck, eigene Texte nicht doppelt; er rückt unter Kästchentexte, die unten stehen. Keine Schemaänderung. **Eigene Entscheide, zu bestätigen:** Vorgabe oben; Lage je Block, nicht je Kästchen; übernommene Zwecke erscheinen nicht am Kästchen. **Offen:** Beim Kopieren eines Blocks gehen eigene Zwecke wie bei einzelnen Klemmen nicht mit.
- **Zweck der Klemme oben oder unten** (Auftraggeber, 13.12.2026, «nur der Verwendungszweck», «je Klemme»): Die Lage des Verwendungszwecks einer losen Klemme (auch der RJ45-Buchse) ist je Darstellung wählbar: rechts (Vorgabe), oben oder unten (`placements.purposeAt`, `setPurposeSide`, Auswahl «Zweck steht» in den Eigenschaften, auch für mehrere gewählte Klemmen). Oben und unten steht der Text senkrecht rechts der Leitung, bei liegender Klemme waagrecht mittig. Schemaversion 13 (Migration ohne Umformung, Testdatei `fixtures/v12.voltaro`), `MIN_CLIENT_SCHEMA` bleibt: Ältere Programmstände behalten das Feld und zeichnen den Zweck rechts. Der Seitenauszug trägt die Lage (`pa`), `EXTRACT_VERSION` 8. Ein fremder Wert wird beim Lesen übergangen. **Eigene Entscheide, zu bestätigen:** senkrechte Schrift (von unten nach oben zu lesen); der obere Text beginnt 3,5 mm über der Klemmenmitte, über der Zeile der Kennzeichen; die Lage gehört der Darstellung (Seite), nicht der Klemme; ein Wechsel der Lage nimmt eine Verschiebung von Hand zurück. **Offen:** Die Kennzeichen selbst überdecken sich in einer Reihe weiterhin.
- **RJ45-Buchse: eigenes Kennzeichen je Buchse** (Auftraggeber, 13.12.2026): Nachtrag im Entwurf `docs/superpowers/specs/2026-12-08-rj45-design.md`. Eine neue Buchse kam bisher in die zuletzt angelegte Leiste des Schranks und hiess auf Seite 2 `-1X1.1:1`. Neu entsteht je Buchse eine Leiste mit einer Klemme, benannt nach Seite und Pfad wie ein Gerät (`-2X3`); am Symbol und als Ziel einer Leitung steht nur das Kennzeichen, ohne Doppelpunkt und Nummer. Gewöhnliche Klemmen kommen nicht in die Leiste einer Buchse (`jackStrips`). Keine Schemaänderung. Bestehende Buchsen behalten ihre Leiste, bis man ihnen eine neue gibt oder neu nummeriert. **Eigener Entscheid, zu bestätigen:** Auch in Klemmenplan und Listen heisst die Buchse als Ziel nur noch `-2X3`; die Suche findet sie weiter als `-2X3:1`.
- **RJ45-Buchse als Klemme** (Auftraggeber, 08.12.2026): Entwurf `docs/superpowers/specs/2026-12-08-rj45-design.md`. Neues Grundsymbol `basis:rj45` («RJ45-Buchse», Gruppe «Klemmen und Stecker», Kennbuchstabe X), einpolig: Eine Linie steht für das ganze Netzwerkkabel. Es ist eine Klemme wie `basis:klemme` (Leiste, Nummer, Zweck, Klemmenplan, Belegung, Potenzialdurchgang 1→2); keine Schemaänderung, `EXTRACT_VERSION` bleibt. Zeichnung selbst erstellt (Kästchen 5 × 5 mm mit Buchsenöffnung), nicht gegen eine Norm geprüft. Der Verwendungszweck steht 2 mm rechts des Kästchens. **Offen:** In einer Reihe trägt jede Buchse ihr volles Kennzeichen (`-X10:1`), die Kennzeichen überdecken sich bei engem Abstand wie bei einzelnen Klemmen; ein Patchfeld als Block mit einem Kennzeichen und Nummern ist nicht gebaut. Die Auflegung einzelner Adern (T568A/B) ist nicht Teil.
- **Leuchttaster und Leuchtschalter** (Auftraggeber, 08.12.2026): Entwurf `docs/superpowers/specs/2026-12-08-leuchttaster-design.md`. Zehn kombinierte Grundsymbole (Taster und rastender Schalter, je mit einem oder zwei Kontakten und Leuchtmelder X1/X2), alles nebeneinander im selben Strompfad im Polabstand, ein Betriebsmittel. Auf Wunsch des Auftraggebers vom selben Tag dazu sechs Symbole mit zwei Kontakten ohne Leuchtmelder (Taster und rastender Schalter, je Schliesser und Schliesser, Schliesser und Öffner, Öffner und Öffner), dieselbe Zeichnung. Keine Schemaänderung, keine neue Funktion. **Eigene Entscheide, zu bestätigen:** Leuchtmelder als Kreis von 4 mm (Meldeleuchte 5 mm), Wirklinie nur bis zum letzten Kontakt, Anschlussnamen zu zweit nach Ordnungsziffer (nicht am Normtext geprüft, F-04). **Nicht gebaut:** Zusammensteller mit getrennten Teilen und Querverweisen, Dreh-, Schlüssel- und Not-Halt-Betätigung mit Leuchtmelder.
- **Zweite Seite neben dem Blatt (Auftraggeber, 15.12.2026):** Entwurf `docs/superpowers/specs/2026-12-15-zweite-seite-design.md`. Eine zweite Seite steht rechts neben dem Blatt, **nur zur Ansicht** (schreibgeschützt, eigener Zoom und Ausschnitt, keine Palette, keine Seitenbereiche). Umschalt-Klick auf einen Verweis öffnet das Ziel im anderen Fenster (im zweiten Fenster springt ein einfacher Klick dort weiter, Umschalt-Klick im ersten); die Seite im Baum hat eine Schaltfläche «Daneben öffnen» (statt Kontextmenü, der Baum hat keines). Die Trennlinie lässt sich ziehen, auch per Pfeiltasten. Zustand und Breite nur im Browser (`localStorage`, `voltaro:second:<Projekt>` und `voltaro:split`), nach dem Neuladen bleibt das Fenster offen; nicht im Projekt, nicht in der Präsenz. Keine Schemaänderung, keine neue Route. Nicht gebaut: Bearbeiten im zweiten Fenster (erst nach Abnahme), mehr als zwei Fenster, Doppelansicht auf schmalen Bildschirmen. Bekannt: Zeigen beide Fenster dieselbe Seite, überschreibt das Schliessen des zweiten die Präsenz (Auswahl, Zeiger) des ersten bis zur nächsten Bewegung.
- **Symbolverzeichnis** (Auftraggeber, 02.12.2026): Dokumentationsteil `symbols` nach den Revisionen, je Schrank die Symbole seiner Darstellungen, einmal je Kennung (neueste Fassung), Zeichnung eingepasst (nie vergrössert, nicht masshaltig). Entwurf: `docs/superpowers/specs/2026-12-02-symbolverzeichnis-design.md`. Offen: Verweise auf die Seiten, eigene Bedeutungen je Symbol.
- **Symbol-Look kompakt und mittig** (Auftraggeber, 02.12.2026): Entwurf `docs/superpowers/specs/2026-12-02-symbol-look-design.md`. **Feste Plätze** je Leiter ab Pfadmitte: L1 −5, L2 0, L3 +5, N +10, PE +15 mm; einpolig L auf der Mitte, 1P+N 0/+5 mm. **Look B «Kompakt»:** Schaltgeräte 10 mm hoch (Anschlüsse ±5 mm), Auslöser-Kästchen beim LS bleiben, Kenndaten unter dem Kennzeichen; Gerätekasten 12,5 mm hoch, Netzanschlüsse auf den festen Plätzen, Anschlussnamen innen; Klemmen im Block 5 × 5 mm. **Umfang:** Grundbibliothek, Klemmenblöcke und einfache Gerätekästen (Netzteile, Zähler, DMX4ALL, Waveshare, LOGO!, KNX, WAGO-Schemasymbole) neu gezeichnet; Loxone nur mittig in den Pfad; WAGO-Fronten, QElectroTech- und SVG-Importe unverändert. **Weg 1:** Das Symbol gibt seine Pfadmitte selbst an (`pathX`, Abschnitt 9.1), «Spalte mittig» richtet sich danach, Symbole ohne `pathX` wie bisher nach dem linkesten Anschluss. Schemaversion 10 (Migration ohne Umformung, Testdatei `fixtures/v9.voltaro`), `MIN_CLIENT_SCHEMA` bleibt; ältere Programmstände verwerfen das Feld. Geänderte Symbole erhalten eine höhere `version`, Anschlusskennungen bleiben; gesetzte Symbole und freigegebene Revisionen bleiben unverändert. Während der Umsetzung entschiedene Lagen (Gerätekasten-Reihen nur aus N/PE mittig, seitliche Anschlüsse, Ableiter-PE, Motor-PE +10 mm, Sensor, Motor einphasig, Switch) stehen im Entwurf unter «Umgesetzt» und sind bei der Abnahme zu bestätigen. Die Zeichnung ist nicht gegen IEC 60617 geprüft.
- **Verwendungszweck an der Klemme** (Auftraggeber, 02.12.2026): Entwurf `docs/superpowers/specs/2026-12-02-klemmenzweck-design.md`. Eine Klemme zeigt den Verwendungszweck des Schutzorgans, an dem sie über die Leitung hängt (abgeleitet in `refs/`, nicht gespeichert); ein eigener Text je Klemme übersteuert (neues flaches Mehrwertfeld `terminals.purpose`, Schemaversion 12). Anzeige im Schema bei einzelnen Klemmen, im Klemmenplan (Spalte «Zweck») und in den Eigenschaften. **Zweck unter dem Klemmenblock** (Auftraggeber, 02.12.2026): Ist der Verwendungszweck der Leiste leer, steht an seiner Stelle (mittig unter dem Block) der Zweck seiner Kästchen, verschiedene mit « / » getrennt; ein eigener Text der Leiste übersteuert. Die Kästchen selbst zeigen ihn im Schema weiterhin nicht.
- **Schnellsuche (Strg+K)** (Auftraggeber, 02.12.2026): Entwurf `docs/superpowers/specs/2026-12-02-schnellsuche-design.md`. Springt zu Betriebsmitteln, Klemmen, Seiten, Schränken, Potenzialen (erste Stelle) und Kabeln; reine Oberfläche plus `searchProject` und `potentialUses` in `shared`, keine Schemaänderung.
- **Aufbau von `refs.ts` und `Canvas.tsx`** (Auftraggeber, 02.12.2026): Entwurf `docs/superpowers/specs/2026-12-02-code-aufbau-design.md`. Nur Aufbau, kein Verhalten: `refs.ts` bleibt Eingang, Teile unter `shared/src/refs/`; die Regel in CLAUDE.md gilt für beide Orte. `Canvas.tsx` in Hooks und Teilkomponenten.
- **Leitungsführung mit Hindernissen** (Auftraggeber, 02.12.2026): Entwurf `docs/superpowers/specs/2026-12-02-leitungsfuehrung-design.md`, Weg A. Neue Leitungen werden beim Zeichnen gesucht (rechtwinklig im 2,5-mm-Raster, zuerst in Anschlussrichtung, nicht durch Symbole, Kennzeichen, Kenndaten, Verwendungszweck, Zweck von Klemmen und Klemmenblöcken (Hinweise aus der Auswertung, mitgeführt beim Ziehen) und Anschlussnamen, nicht auf Leitungen, Schienen und Rahmen entlang, wenige Knicke) und als Zwischenpunkte mit Merker `routed: 'auto'` gespeichert; Schemaversion 11, `MIN_CLIENT_SCHEMA` bleibt. Bestehende Leitungen und freigegebene Revisionen bleiben unverändert; «Verlauf zurücksetzen» stellt eine Leitung um. Beim Verschieben, Drehen und Spiegeln werden angehängte `auto`-Leitungen neu gesucht, von Hand geführte nicht. Kennzeichen und Kenndaten werden **nicht** überquert. Messung (`scripts/measure-route.ts`, 209 Symbole, 200 Leitungen, Node): Hindernisfeld 4–7 ms, kurzer Weg 0,5 ms, Weg quer über die Seite 4,6 ms (Median); ein eingeschlossenes Ziel ohne Weg kostet auf A3 bis 56 ms. Die Vorschau sucht nur, wenn sich Ziel oder Seite ändern. Die Darstellung der Seite rechnet nicht mehr als vorher (gespeicherte Wege).
- **Polabstand 5 mm** (Auftraggeber, 02.12.2026): Mehrpolige Grundsymbole, Schienensätze und der Versatz beim allpoligen Verbinden stehen wie die Klemmenblöcke im Abstand von 5 mm (vorher 7,5 mm). Betroffene Symbole erhalten `version` 2; keine Migration, Bestehendes behält 7,5 mm. Entwurf: `docs/superpowers/specs/2026-12-02-polabstand-design.md`.
- **Klemmenblöcke** (Auftraggeber, 01.12.2026, ersetzen die ersten): Ein Block ist eine eigene Klemmenleiste mit eigenem Kennzeichen; jedes Kästchen ist eine echte Klemme (Symbol `basis:klemmenkasten`, nicht in der Auswahl), der Name die Klemmennummer (manuell). Der Block setzt keine Potenziale (Variante A). Die Gruppe ergibt sich aus Leiste und Nachbarschaft im Abstand von 5 mm, nicht aus einer gespeicherten Blockkennung. Kennzeichen und Zweck am ersten Kästchen als Annotation (`refs.ts`), Löschen nimmt die Leiste mit, Vorlagen je Projekt als Makro. Entwurf: `docs/superpowers/specs/2026-12-01-klemmenbloecke-neu-design.md`. Klemmen am gesetzten Block einfügen, tauschen, umbenennen und entfernen: `shared/src/block-edit.ts`, Eigenschaften «Klemmen des Blocks» (nur waagrechte Reihen; Entfernen löscht die Leitungen des Kästchens mit, Rückgängig im Hinweis). Offen: Klemmen, die nur im Klemmeneditor angelegt werden, haben kein Kästchen im Block; eine gewöhnliche Klemme landet in der zuletzt angelegten Leiste, auch wenn das ein Block ist.
- **Waveshare:** Relaisklemmen heissen nach ihrer Lage `CH1.1` bis `CH1.3`; welche davon Öffner, Schliesser und gemeinsam ist, bleibt am Gerät zu prüfen. RS485 ist auf den Bildern nicht vorhanden.
- **Siemens LOGO!:** ein Symbol je Typ für 0BA8 bis 0BA2; bei 24CE und 24RCE ist das Klemmenbild nur für 0BA0 belegt. Nicht enthalten: LOGO!Power, CSM, CMK, CMR, CIM, Contact. Die Nutzungsbedingungen von Siemens sind nicht geprüft; übernommen sind nur technische Bezeichnungen, keine Grafiken oder Texte.
- **WAGO 750:** Der Auftraggeber hat dem langsamen automatisierten Laden von wago.com am 01.12.2026 zugestimmt; die Nutzungsbedingungen sind nicht geprüft. Übernommen sind nur technische Bezeichnungen; die Fronten sind selbst gezeichnet, vereinfacht und ohne Logo. Ein Symbol je Grundnummer. **Angenommen:** Frontbreite der PFC der 2. Generation und des PFC300 (fehlt in den Handbüchern). Eigene Namen: Zusammenzug von Klemmennummer und Bezeichnung, `X3.3` für Steckerkontakte, `RJ-45 1` und `2` am 750-849, `Stecker 1–20` der Flachbandmodule, auf der Front `H1` für HART. Ex-i-Module der gewählten Nummernbereiche sowie 750-627 und 750-628 sind enthalten, XTR nicht.
- **Symbolfunktion «Ansicht» (`view`):** aus der Kennung abgeleitet, darum keine Schemaänderung. Ältere Programmstände behandeln Fronten als gewöhnliche Darstellung; steht die Front dort vor dem Schemasymbol, gilt sie als Hauptdarstellung.
- **DMX4ALL:** ein Symbol je Produkt; eigene Namen für Relaisklemmen und DMX-Gruppen. Offen: Handbuch zum PixxSplitter DR8 (zugeordnet war das des X9HR), ausgelaufene Produkte (keine Unterlagen), Belegung von Pin 7 und 8 am DMX-PWM 8 (Liste im Blatt lückenhaft), Polung der Versorgung am DMX-LED-Dimmer BB4 MK2 (im Bild liegt die rote Ader an GND; übernommen ist die Beschriftung).
- **Kenndaten, Vorschläge für Schmelzsicherungen:** Die Werte (Diazed DI/DII/DIII/DIV, Neozed D01 bis D03, NH00 bis NH3 mit gG, bei NH zusätzlich aM) stammen aus dem Gedächtnis und sind **ungeprüft**; der Strombereich von Diazed DI ist wie bei DII **angenommen**. Es sind nur Vorschläge, eigener Text bleibt möglich. Quelle in `packages/shared/src/ratings.ts`. Verträglichkeit: Ältere Programmstände ignorieren das Feld in den Betriebsmitteln; eine Legende mit Spalte «Kenndaten» zeigen Programmstände vor dieser Version nicht an. Vor produktivem Einsatz gegen Norm oder Herstellerangaben prüfen.

**QR-Link auf dem Deckblatt (Entscheid vom 02.12.2026):** Je Schrank ein Freigabelink (`/s/<Token>`), der ohne Anmeldung nur das PDF der neuesten freigegebenen Revision dieses Schranks liefert. Das Token (32 Zufallsbytes) liegt **im Klartext** in der Datenbank, damit der Server es beim Freigeben als QR-Code ins Deckblatt drucken und Bearbeitern erneut anzeigen kann (ein Hash ginge nicht). Die Offenlegung ist dieselbe wie bei den gespeicherten freigegebenen PDF in derselben Datenbank. Das Token steht nie in Protokollen oder im Sicherheitsprotokoll, der Link führt in keine andere Route, ist begrenzt (Abrufe je IP und Minute) und jederzeit widerrufbar; Neu ausstellen entwertet gedruckte Codes. Der Code steht nur im PDF, das nach Ausstellen des Links entsteht; bestehende PDF bleiben unverändert. Der Export-PDF-Weg (`/api/projects/:id/pdf`) druckt den Code nur für Bearbeiter und Admins; die PDF freigegebener Revisionen tragen den Code immer (er ist zum Aufdrucken und Scannen gedacht) und bleiben für Leser über die Revisionsroute abrufbar, so gewollt.

**QR-Link, Stand 02.12.2026: umgesetzt, wartet auf Abnahme.** Server (Verwaltung, `/s/<Token>`, QR auf dem Deckblatt) und Oberfläche («Link für Vor-Ort-Ansicht» im Prüfungsdialog, nur Bearbeiter und Admin) stehen. `GET .../share-link` liefert dazu `url` und `qr`, weil der QR-Code serverseitig entsteht. Vite-Vorschau leitet `/s/` an den Server, der Service Worker lässt `/s/` aus. Browsertest: `e2e/share.spec.ts`.

**Eigene QR-Adresse und Lage des Codes (Entscheid vom 03.12.2026):** Der QR-Code steht oben rechts auf dem Deckblatt (Oberkante 25 mm, rechter Rand 380 mm), Texte im Band des Codes werden schmaler umgebrochen. Je Schrank lässt sich eine eigene Adresse eintragen (Einstellung `loc:<Schrank>:qrUrl`, Projektdaten), damit das PDF auf einem fremden Server liegen kann und Voltaro nicht öffentlich erreichbar sein muss. Die eigene Adresse gewinnt über den Freigabelink und wird auch ohne Link gedruckt. **Sicherheitsfrage, entschieden:** nur `http` und `https`, höchstens 500 Zeichen, ohne Anmeldedaten in der Adresse; Ungültiges zählt beim Lesen nicht (`parseQrUrl`). Setzen dürfen alle, die die Projektdaten ändern dürfen. Die Adresse ist nicht geheim (sie steht in den Projektdaten): Der Export zeigt den Code darum auch Lesern und Prüfern. Voltaro ruft die Adresse nie selbst ab. Der PDF-Erzeuger liest sie aus demselben Stand wie das PDF (bei der Freigabe aus dem eingefrorenen Stand).

**Grundbauteile der Elektronik (Entscheid vom 15.12.2026):** Widerstand, Potentiometer, Kondensator, Elektrolytkondensator, Spule, Diode, Z-Diode und LED in der Grundbibliothek, Kategorie «Elektronik», selbst gezeichnet, `unverified`. **Zu bestätigen:** Die Kennbuchstaben (R für Widerstand, Potentiometer, Spule, Dioden; C für Kondensatoren; P für die LED) folgen IEC 81346-2:2019 als Vorschlag und sind nicht an der Norm geprüft. Entwurf: `docs/superpowers/specs/2026-12-15-elektronik-design.md`.

---

## Quellen

- QElectroTech [ELEMENTS.LICENSE](https://raw.githubusercontent.com/qelectrotech/qelectrotech-source-mirror/master/ELEMENTS.LICENSE) und [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/legalcode)
- [IEC 60617 Datenbank](https://std.iec.ch/iec60617) (Abonnement)
- [KNX: Logo auf nicht registrierten Produkten](https://support.knx.org/hc/en-us/articles/4692536334866-Use-of-KNX-logo-on-unregistered-products), [KNX: Logo in Publikationen](https://support.knx.org/hc/en-us/articles/4741645555730-Use-of-KNX-logo-on-publications)
- [Hocuspocus Hooks](https://tiptap.dev/docs/hocuspocus/server/hooks), [Authentifizierung](https://tiptap.dev/docs/hocuspocus/guides/authentication)
- [Loxone-Datenblatt Tree Extension 100218](https://pim.loxone.com/datasheet/100218-tree-extension) als Beispiel eines offiziellen Datenblatts
