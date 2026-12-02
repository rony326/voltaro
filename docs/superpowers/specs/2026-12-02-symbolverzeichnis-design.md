# Entwurf: Symbolverzeichnis in der Dokumentation

Stand 02.12.2026, vom Auftraggeber freigegeben («Passt»). [A] = Auftraggeber, [V] = Vorschlag.

## Ziel

Die Dokumentation eines Schranks enthält ein Blatt, das alle in diesem Schrank gezeichneten Symbole als Zeichnung mit Namen zeigt. [A]

## Verhalten

- Neuer Dokumentationsteil `symbols`, Name «Symbolverzeichnis», in `DOC_PARTS` zwischen Revisionen und Stromlaufplänen; standardmässig angehakt, abwählbar. Das Inhaltsverzeichnis nimmt das Blatt mit auf. Blattnummer `Y1`, `Y2` …, A3 quer. [V]
- Inhalt je Schrank: Symbole der Darstellungen auf den Seiten dieses Schranks, jedes einmal (bei mehreren Versionen die neueste). Keine Symbole anderer Schränke, keine unbekannten. [V]
- Spalten: Symbol (Zeichnung), Name, Kennbuchstabe (mit Übersteuerung des Projekts), Gruppe. Sortiert nach Gruppe, dann Name. [V]
- Die Zeichnung wird in ein Feld von höchstens 14 mm Höhe eingepasst: verkleinert, nie vergrössert, Seitenverhältnis bleibt, mittig. Texte in Gerätekästen (Anschlussnamen) entfallen wie in der Auswahl. Die Zeichnung ist darum nicht masshaltig. [V]
- Ohne Symbole entfällt das Blatt. Schwarzweiss ändert nichts.

## Technik

Tabellenzeilen (`TableRow`) erhalten optional eine Zeichnung in einer Zelle (`symbol`), wie sie heute ein Farbmuster tragen können. `paginateTable` gibt solchen Zeilen eine Mindesthöhe, `drawTable` zeichnet die eingepassten Formen (`fitShapes`). `symbolLegend(context, locationId)` liefert die Tabelle aus `project.placements`. Kein neues Dateiformat, keine Migration, `EXTRACT_VERSION` bleibt.

## Nicht enthalten

Auswahl einzelner Symbole, eigene Bedeutungen je Symbol, Verweise auf die Seiten, Anzahl.
