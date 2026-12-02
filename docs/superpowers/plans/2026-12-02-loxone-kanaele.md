# Loxone-Aussehen und Kanalzuordnung Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans.

**Goal:** Loxone-Geräte nach dem Muster zeichnen; Kanäle (Relais, Eingänge, Analog, Dimmer, DMX) per Kanalkontakt im Strompfad zuordnen, mit Spiegel wie Spule und Kontakt.

**Architecture:** `device-box.ts` bekommt eine Beschreibung mit Gruppen (Farbe, Name), Pfeilschild und Relaiszeichen (Symbolformen können `fill`, `dash`, `color`); der Kanalkontakt ist ein `contact`-Symbol, das Gerät eine `coil`-Funktion im Kontaktspiegel (`keyFunction`); Kanalwahl setzt `pinNames` der Darstellung; Kanalliste wird aus den Anschlüssen des Geräts abgeleitet.

**Spec:** `docs/superpowers/specs/2026-12-02-loxone-kanaele-design.md` (Muster: `docs/superpowers/specs/2026-11-30-loxone-muster.svg`, 1:1, 5-mm-Raster)

## Global Constraints

- Regeln aus `CLAUDE.md`; UI-Texte nur in `packages/shared/src/texts.ts`, Deutsch, kein ß. Änderungen nur über Befehle aus `shared`, Referenzen über IDs, Mehrwertfelder wie bisher (`pinNames`/`pn`).
- Anschlüsse und ihre Lage ändern sich nicht (keine `version`-Erhöhung nur wegen Aussehen nötig? Aussehen ist Geometrie: `version` trotzdem erhöhen, damit Projekte das neue Bild beim «Symbol aktualisieren» bekommen; bestehende Projekte behalten ihre eingefrorenen Symbole). Herstellersymbole bleiben `unverified`.
- Verweise und Kontaktspiegel nur in `shared/src/refs.ts`; Funktion eines Symbols steckt in `keyFunction`; neue Funktionen auch im Seitenauszug berücksichtigen, bei geänderter Auszugsform `EXTRACT_VERSION` erhöhen und beide Richtungen der Verträglichkeit testen. Kein Schemasprung ohne Migration.
- Je Aufgabe: Test zuerst, `npm run check && npm test && npm run build`, Commit auf Deutsch im Imperativ, Branch `loxone`. Playwright: `R=~/.cache/pw-libs/root; export LD_LIBRARY_PATH=$(find $R/usr/lib -type d | tr '\n' ':') FONTCONFIG_FILE=$R/fonts.conf`; E2E nacheinander, eine zweite Sitzung kann Port 4173 belegen.

## Review Focus

1. Gerät mit Kanalkontakten auf zwei Seiten, einer gelöscht, einer doppelt belegt. Erwartet: Spiegel zeigt nur lebende Kontakte, Doppelbelegung gemeldet, nichts Unaufgelöstes verschwindet.
2. Kanalkontakt ohne zugeordnetes Gerät oder Gerät ohne Kanäle. Erwartet: kein Fehler, unaufgelöst angezeigt.
3. Kontaktnummerierung (13/14) und automatische Kennzeichen bei Loxone-Geräten als Spule. Erwartet: Kanalnamen (Q1.1) werden nie überschrieben.
4. Gleichzeitige Kanalwahl durch zwei Personen. Erwartet: Konflikt wie bei den anderen Angaben.
5. Alte Projekte mit eingefrorenen Loxone-Symbolen und alter Client. Erwartet: unverändert darstellbar, kein Fehler.

---

### Task 1: Gerätekasten nach Muster (Loxone)

**Files:** `packages/shared/src/device-box.ts` (+ Gruppen, Farbe, gestrichelter Rahmen, Pfeilschild, Relaiszeichen), `packages/shared/src/vendor-loxone.ts` (Gruppen je Gerät als Daten), `packages/shared/test/` (Symbole, Geometrie, Anschlusslagen), `docs/symbolformat.md`.

**Interfaces:** Produces: `BoxInput` um optionale `groups?: { side: 'top'|'bottom'|'left'|'right'; from: number; count: number; label: string; color: string }[]`, `arrow?: string` (Funktionsname im Pfeilschild), `dashed?: boolean`, `contactsBetween?: boolean` (Schliesser-Zeichen zwischen Klemmenpaaren `.1`/`.2`); bestehende Aufrufer ohne diese Felder zeichnen unverändert (Test: Geometrie der KNX/Siemens/Power-Kästen identisch).

- [ ] Tests zuerst: Pin-Lagen und -Namen aller bisherigen Loxone-Symbole bleiben (Vergleich vor/nach), je Gruppe ein Balken mit der Farbe (grün `#9acd32`-artig wie im Muster, blau, rot, grau, schwarz: Werte aus dem SVG ablesen), Gruppenname und Pfeilschild vorhanden, Relaisausgänge mit Schliesser-Zeichen; `unverified` bleibt.
- [ ] Implementieren: Gruppen je Gerät aus dem Muster ablesen (KNX, DALI, 1-Wire, Tree, Modbus, DI, Nano, Relay, Miniserver; übrige Loxone-Geräte nach denselben Regeln: Versorgung grün, Link blau, Relais rot, Analog grau, Bus schwarz), Rahmen gestrichelt, Kennzeichen links oben (`tagAt`), `version` erhöhen; Handbuch/Symbolformat ergänzen.
- [ ] Commit «Zeichne Loxone-Geräte nach dem Muster».

### Task 2: Kanalkontakt und Kanalzuordnung

**Files:** `packages/shared/src/symbols.ts` (`FUNCTIONS`/`keyFunction`), `packages/shared/src/library.ts` (Symbol Kanalkontakt), neu `packages/shared/src/channels.ts`, `refs.ts` (Spiegel prüfen, nicht umbauen), `packages/client/src/editor/ElementDetails.tsx` (Feld «Kanal»), `texts.ts`, Tests, `e2e/`, Handbuch.

**Interfaces:** Produces: `channelsOf(symbol: SymbolDef): { id: string; label: string; pins: string[] }[]` (gruppiert nach Kanal: `Q1.1`+`Q1.2` → Kanal `Q1`; `I1`; `AI1+`/`AI1-` → `AI1`; `AQ1`; DMX-Kanäle), `channelNames(channel): Record<pinId,string>` für die Anschlussnamen des Kontakts; Symbol `basis:kanalkontakt` (Schliesser, zwei Anschlüsse `1`,`2`, Funktion `contact`, nicht in `DIGITS`); Loxone-Kästen (und später DMX4ALL) haben Funktion `coil` im Kontaktspiegel.

- [ ] Tests zuerst: `channelsOf` für Miniserver (Q1…Q8, I1…I8, AI1…AI4), Relay Extension, Dimmer Extension, Nano; Kanalwahl setzt `pn` des Kontakts; Spiegel am Gerät «Q1.1/Q1.2  Seite.Pfad», Kontakt zeigt «(Seite.Pfad)»; Doppelbelegung meldet `contact-duplicate`; `assignContactNames` und automatische Kennzeichen überschreiben die Kanalnamen nicht; Seitenauszug kennt die Funktion; E2E: Miniserver setzen, Kanalkontakt in einen Strompfad setzen, «Kanal» = Q1 wählen, Spiegel sichtbar.
- [ ] Implementieren (Spec Teil 2); Wahl «Kanal» im Detailbereich (Liste aus `channelsOf` des zugeordneten Geräts, bereits belegte kennzeichnen); `EXTRACT_VERSION` nur wenn die Auszugsform sich ändert.
- [ ] Commit «Ordne Loxone-Kanäle Kontakten im Strompfad zu».

### Task 3: DMX4ALL

**Files:** `packages/shared/src/vendor-dmx4all.ts`, `channels.ts`, Tests, Handbuch, PLAN §13, Beispielprojekt (`npx tsx scripts/make-example.ts`, falls Loxone enthalten).

- [ ] Tests zuerst: `channelsOf` für DMX4ALL-Relais-, Analog- und Dimmergeräte (Kanäle aus ihren Anschlussnamen), Funktion `coil` im Spiegel, einfache Variante mit Gruppen ohne Pfeilschild.
- [ ] Implementieren; PLAN §13: Kanalzuordnung und Muster festhalten, Abweichungen nennen; Handbuch: Abschnitt «Kanäle zuordnen».
- [ ] Beispielprojekt um einen Kanalkontakt am Miniserver ergänzen und neu erzeugen; Commit «Ordne DMX4ALL-Kanäle zu und halte die Loxone-Darstellung fest».
