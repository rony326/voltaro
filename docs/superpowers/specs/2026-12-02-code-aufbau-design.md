# Aufbau von `refs.ts` und `Canvas.tsx`

Entwurf vom 02.12.2026, vom Auftraggeber freigegeben («Passt»), samt Änderung der Regel zu `refs.ts` in CLAUDE.md.

## Anlass

`shared/src/refs.ts` (960 Zeilen) und `client/src/editor/Canvas.tsx` (670 Zeilen) sind die grössten Dateien. In `refs.ts` steckt die Last in einer Funktion (`ProjectResolver.view`, rund 370 Zeilen verschachtelter Hilfsfunktionen); `Canvas.tsx` vereint Zoom, Gesten, Tastatur, Verbinden und Überlagerungen in einer Komponente.

## Grundsatz

Nur der Aufbau ändert sich, nicht das Verhalten: keine neue Funktion, keine Schemaänderung, `EXTRACT_VERSION` bleibt, Seitenauszüge bleiben Byte für Byte gleich.

## `refs.ts` → `shared/src/refs/`

| Datei | Inhalt |
|---|---|
| `refs/extract.ts` | Seitenauszug: `EXTRACT_VERSION`, Schema, `extractPage`, `readExtracts` |
| `refs/types.ts` | gemeinsame Typen (`Located`, `Project`, `RailEnd` …) |
| `refs/resolver.ts` | schrittweise Auswertung je Seite (`build`, `add`, `remove`), unverändert verschoben |
| `refs/rails.ts` | Schienenfortsetzungen |
| `refs/wires.ts` | Leitungsziele, Adern, Abbruchstellen |
| `refs/annotations.ts` | Verweistexte und Kontaktspiegel |
| `refs/issues.ts` | projektweite Prüfungen |
| `refs/renumber.ts` | Neunummerieren, Geräteauswahl |

`refs.ts` bleibt der einzige Eingang und reicht alles weiter; kein Aufruf ausserhalb ändert sich. Die Hilfsfunktionen aus `view()` erhalten ihre gemeinsamen Nachschlagetabellen über ein Kontextobjekt. Die genaue Grenze zwischen den Teilen darf sich beim Umsetzen nach den tatsächlichen Abhängigkeiten richten.

**Regel (CLAUDE.md):** «Verweise, Kontaktspiegel und projektweite Prüfungen nur in `shared/src/refs.ts` und `shared/src/refs/`.»

## `Canvas.tsx` → Hooks und Teilkomponenten

- `useViewport`: Zoom, Verschieben, Zwei-Finger-Geste, Einpassen
- `useWireTool`: Verbinden samt Wegsuche, Polzahl, Vorschau und roten Marken
- `useEditorKeys`: Tastatur
- `gestures.ts`: reine Rechenfunktionen zum Ziehen (`shifted`, `moveDelta` …), ohne Browser testbar
- `Overlay.tsx`: Fadenkreuz, Vorschau, Pol-Marken

## Absicherung

- Eigener Worktree (`voltaro-aufbau`, Zweig `aufbau`), kleine Commits, je Schritt `npm run check` und alle Unit-Tests.
- Am Ende alle Browsertests, `extract-compat` und Leistungsmessung (`scripts/make-large.ts` bzw. Messskripte) vorher und nachher.
