# Schnellsuche (Strg+K)

Entwurf vom 02.12.2026, vom Auftraggeber freigegeben («Ja»): Strg+K, Potenziale springen zur ersten Stelle.

## Zweck

Im Projekt schnell an eine Stelle springen, ohne den Seitenbaum zu durchsuchen, besonders in grossen Anlagen und wenn der Seitenbaum eingeklappt ist (Zweig `bedienung`, Paket 3).

## Bedienung

- **Strg+K** (Mac ⌘K) oder der Knopf «Suchen» in der Kopfzeile öffnet ein Suchfeld mit Trefferliste.
- Tippen filtert sofort; ↑/↓ wählt, **Enter** springt, **Esc** schliesst; ein Klick auf einen Treffer springt ebenfalls.
- Der Sprung nutzt denselben Weg wie Prüfhinweise und Verweise: Seite öffnen, Element wählen.
- Auch offline und mit Leserecht.

## Was gefunden wird

| Art | Suchbegriffe | Ziel |
|---|---|---|
| Betriebsmittel | Kennzeichen (`-Q1`, `Q1`, `=A1+S1-Q1`), Verwendungszweck, Kenndaten, Symbolname | Hauptdarstellung (bei Schützen die Spule) |
| Klemme | `-X1:3`, `X1 3` | gezeichnete Klemme |
| Seite | Nummer, Name | Seite öffnen |
| Schrank | `+S1`, Name | erste Seite des Schranks |
| Potenzial | Name (`L1`, `24V`) | erste Stelle (Schiene, Leitung oder Symbol) in Blattreihenfolge; der Treffer nennt die Anzahl Seiten |
| Kabel | `-W1` | Kabelliste öffnen |

Reihenfolge: genau, dann Beginn, dann enthalten; bei Gleichstand der aktuelle Schrank zuerst, dann Blattreihenfolge. Gross-/Kleinschreibung egal, Kennzeichen mit oder ohne führendes `-`, `+`, `=`. Höchstens 50 Treffer.

## Technik

- `shared/src/search.ts`: reine Funktion `searchProject(project, query, options)` auf der vorhandenen Auswertung.
- Die Auswertung (`refs/`) liefert neu `potentialUses(potentialId)`: Stellen eines Potenzials in Blattreihenfolge, aus den vorhandenen Seitenauszügen. Keine Schemaänderung, `EXTRACT_VERSION` bleibt.
- Client: Dialog `SearchDialog.tsx`, Taste in `ProjectView.tsx`, Texte in `texts.ts`. Keine neue Abhängigkeit.

## Nichtziele

Ersetzen (gibt es in «Tabellen»), Befehle tippen, Symbole suchen und setzen (Symbolauswahl, Zweig `bedienung`), Volltext in freien Texten, Heranzoomen an das Ziel.

## Prüfung

Unit-Tests für `searchProject` und `potentialUses` (alle Arten, Reihenfolge, Schreibweisen); Browsertest: Strg+K, `-Q1`, Enter: Seite offen, Element gewählt.
