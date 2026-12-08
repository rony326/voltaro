# Blattformat je Projekt

Freigegeben vom Auftraggeber am 08.12.2026 («Passt»).

## Anlass

Das Format wird heute je Seite gewählt (A3 quer, A4 hoch, A4 quer); Deckblatt, Verzeichnisse, Listen und Klemmenplan sind immer A3 quer. Der Auftraggeber will das Papier je Projekt einmal festlegen: A3 oder A4.

## Ziel und Abgrenzung

- Eine Einstellung «Blattformat» je Projekt: A3 quer oder A4 quer. Sie gilt für alle Seiten und alle erzeugten Blätter; die Wahl je Seite entfällt.
- A4 bleibt, wie am 01.12.2026 entschieden, auf A3-grosser Fläche gezeichnet und wird mit rund 71 % gedruckt. Darum ändern sich beim Umstellen keine Koordinaten.
- Nicht Teil: A4 hoch als Projektformat (Auftraggeber: nicht nötig), echtes A4 im Massstab 1:1, ein Format je Schrank.
- Darf nicht passieren: Inhalt verschwindet still vom Blatt, oder ein bestehendes Projekt sieht nach dem Update anders aus, ohne dass jemand etwas eingestellt hat.

## Wege

1. **Die Einstellung besitzt das Format, die Seite folgt (gewählt).** `sheetFormat` in den Projekteinstellungen; das Format einer Seite wird beim Lesen daraus abgeleitet. Nichts wird umgeschrieben, die Einstellung lässt sich zurücknehmen, «Rückgängig» ist ein Schritt.
2. **Einstellung schreibt das Format in jede Seite.** Zwei Besitzer derselben Information, und spätere Seiten könnten abweichen. Verworfen (harte Regel: ein Besitzer).
3. **Schemaänderung: Format von der Seite ins Projekt verschieben.** Migration und brechende Änderung für ältere Programmstände ohne Mehrwert gegenüber Weg 1. Verworfen.

## Entwurf

- **Einstellung** `sheetFormat` (`A3L` oder `A4L`) in `settings` des Strukturdokuments, gelesen mit `projectFormat(indexDoc)`. Ohne Eintrag oder mit ungültigem Wert gilt wie bisher das Format je Seite. Keine Schemaänderung, keine Migration; ältere Programmstände übergehen den Eintrag (gleiche Zeichenfläche, nur der Druckmassstab weicht ab).
- **Seiten:** `readIndex` liefert in `format` das geltende Format (`sheetFormat(gespeichert, Projekt)`), in `storedFormat` das gespeicherte. Alles, was Blätter zeichnet oder Pfade zählt, liest weiter `format` und folgt damit von selbst (Editor, PDF, Vergleich, Verweise).
- **A4 hoch bleibt A4 hoch** (eigener Entscheid): Eine Seite, die als A4 hoch gespeichert ist, hat eine andere Zeichenfläche (297 × 420 mm). Sie folgt dem Projektformat nicht, sonst läge ihr unterer Teil ausserhalb des Blatts. Die Seite zeigt einen Hinweis und den Knopf «Auf Projektformat umstellen».
- **Erzeugte Blätter** (Deckblatt, Inhaltsverzeichnis, Revisionen, Symbolverzeichnis, Klemmenplan, Stück-, Kabel- und Farbliste) nehmen das Projektformat, ohne Einstellung A3 quer wie bisher.
- **Legenden:** Querformat folgt dem Projekt, A4 hoch bleibt A4 hoch (gleiche Regel wie bei Seiten). Die Auswahl der Legende zeigt bei festem Projektformat nur noch «A4 hoch» und das Projektformat.
- **Pfade und Zeilen:** Es gelten die Zahlen des geltenden Formats (`pathsA3L` bzw. `pathsA4L`). Sind sie verschieden eingestellt, ändern sich beim Umstellen die Pfadnummern in Verweisen; das ist gewollt und gleich wie beim bisherigen Formatwechsel einer Seite.
- **Bedienung:** In den Projekteinstellungen «Blattformat» mit «Je Seite wählbar», «A3 quer», «A4 quer». Ist ein Format fest, steht bei der Seite statt der Auswahl das Format mit dem Zusatz «(Projekt)».
- **Freigegebene Revisionen** sind eigene Stände mit eigenen Einstellungen und bleiben unverändert.

## Prüfung

- Tests: geltendes Format je Seite mit und ohne Einstellung, A4 hoch bleibt, ungültiger Wert wird übergangen, Rückgängig; erzeugte Blätter und Legenden im PDF-Aufbau; Druckmassstab.
- e2e: Einstellung setzen, Auswahl an der Seite verschwindet.
