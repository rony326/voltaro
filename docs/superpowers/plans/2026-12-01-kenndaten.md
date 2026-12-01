# Kenndaten Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans.

**Goal:** Feld «Kenndaten» am Betriebsmittel mit Vorschlägen (LS, FI, FI/LS, Schmelzsicherungen), Anzeige auf dem Schema, in Legenden und Stückliste.

**Architecture:** Neues flach gespeichertes Mehrwertfeld `rating` an `devices`; Vorschlagstabelle in `shared`; Eingabe mit `<datalist>`; Anzeige als verschiebbare Beschriftung in `scene.ts`.

**Spec:** `docs/superpowers/specs/2026-12-01-kenndaten-design.md`

## Global Constraints

- Regeln aus `CLAUDE.md`; UI-Texte nur in `packages/shared/src/texts.ts`, Deutsch, kein ß. Mehrwertfeld flach (`isLazyField`), Änderungen nur über Befehle, Referenzen über IDs.
- Kein Schemaversionssprung; Seitenauszug unverändert (sonst `EXTRACT_VERSION` und beide Richtungen der Verträglichkeit testen).
- Vorschlagswerte der Schmelzsicherungen sind ungeprüft: in PLAN §13 festhalten.
- Je Aufgabe: Test zuerst, `npm run check && npm test && npm run build && npm run test:e2e`, Commit auf Deutsch im Imperativ. Branch `kenndaten`.
- Playwright: `R=~/.cache/pw-libs/root; export LD_LIBRARY_PATH=$(find $R/usr/lib -type d | tr '\n' ':') FONTCONFIG_FILE=$R/fonts.conf`. Eine zweite Sitzung kann parallel in einem anderen Arbeitsbaum laufen: bei belegtem Port später wiederholen.

## Review Focus

1. Zwei Personen tragen gleichzeitig verschiedene Kenndaten ein. Erwartet: Konflikt wie bei den anderen Angaben, nichts geht verloren.
2. Betriebsmittel mit zwei Darstellungen (Spule und Kontakt). Erwartet: Kenndaten nur an der Darstellung mit Kennzeichen, keine Doppelung.
3. Langer Wert und Symbol ohne Kennzeichen. Erwartet: lesbar, keine Überlappung mit dem Kennzeichen (verschiebbar).
4. Kopieren und Einfügen eines Betriebsmittels samt Kenndaten, auch in ein anderes Projekt. Erwartet: Wert bleibt.
5. Ältere Projektdatei und alter Client. Erwartet: kein Fehler.

---

### Task 1: Feld und Vorschläge

**Files:** Modify `shared/src/{entities,texts,index,fragment,table,project-data}.ts`, `client/src/MvField.tsx`, `client/src/editor/ElementDetails.tsx`, `PLAN.md`; Create `shared/src/ratings.ts`, `shared/test/ratings.test.ts`; Test `e2e/phase5.spec.ts` (oder neue Datei)

**Interfaces (Produces):**
- `DEVICE_DATA` enthält `'rating'`; `FIELD_NAMES.rating` und `T`-Text «Kenndaten».
- `ratingSuggestions(symbolKey: string, used?: Iterable<string>): string[]` in `ratings.ts`: Standardwerte nach Symbolkennung ohne Version (`basis:ls-1p`, `basis:ls-3p`, `basis:fi-4p`, `basis:fils-2p`, `basis:sicherung`, `basis:sicherung-3p`), danach die verwendeten Werte, ohne Doppelte, Reihenfolge stabil; sonst leer.
- Legendenfeld `rating` (Spaltenbreite 22) und Stücklistenspalte «Kenndaten».
- Eingabe: `MvField` erhält optionale `suggestions: string[]` (→ `<datalist>`), Eingabe von eigenem Text bleibt möglich; in den Angaben zum Betriebsmittel nur für Darstellungen mit Vorschlägen als Dropdown, sonst Freitext.

Regeln: Werte der Tabelle im Entwurf wörtlich. Kopieren/Einfügen und Makros erhalten das Feld (`fragment.ts`).

- [ ] Tests: Vorschlagslisten je Symbolart (Anzahl und Stichproben, Reihenfolge, Duplikate, verwendete Werte angehängt), gleichzeitige Eingabe ergibt Konflikt, Fragment-Round-trip, Legende und Stückliste mit Spalte; Playwright: Dropdown wählen, eigenen Text tippen. Zuerst rot.
- [ ] Umsetzen, grün, alle Prüfläufe, Commit «Führe das Feld Kenndaten mit Vorschlägen ein».

### Task 2: Anzeige auf dem Schema

**Files:** Modify `shared/src/{scene,page}.ts` (nur falls nötig), `server/src/pdf-render.ts` (nur falls nötig), `docs/benutzerhandbuch.md`, `docs/symbolformat.md` (falls Beschriftungsschlüssel dort stehen); Test `shared/test/{labels,documentation}.test.ts`, `e2e/rails.spec.ts` oder neue Datei

**Interfaces (Consumes):** Feld `rating` aus Aufgabe 1; Beschriftungsschlüssel und `placeLabel`/`moveLabel` aus `labels.test.ts`-Modell.

Regeln: Unter dem Kennzeichen, Schriftgrösse wie das Kennzeichen, verschiebbar und zurücksetzbar wie die anderen Beschriftungen (Schlüssel `rating`), Bildschirm = PDF = Vergleich; nur an der Darstellung mit Kennzeichen (bei Kontakt/Spule gilt die Darstellung des Betriebsmittels mit Tag wie beim Kennzeichen); ohne Wert nichts; Klemmen und Symbole ohne Betriebsmittel zeigen nichts.

- [ ] Tests: Form unter dem Kennzeichen, Verschieben und Zurücksetzen, PDF-Position, Vergleich, leerer Wert, zwei Darstellungen, Spiegelung/Drehung; Playwright: Wert eingeben → am Symbol sichtbar → ziehen. Zuerst rot.
- [ ] Umsetzen, grün, alle Prüfläufe, Handbuch, Commit «Zeige Kenndaten am Betriebsmittel».
