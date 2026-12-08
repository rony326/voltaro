# Leuchttaster und Leuchtschalter

Wunsch des Auftraggebers vom 08.12.2026: Industrietaster und -schalter mit Leuchtmelder zeichnen, bestückbar mit LED und zwei verschiedenen Kontakten. Entscheid: kombinierte Symbole, «alle im selben Pfad, Kontakte und LED gleich nebeneinander». Die Zeichnung ist am Vorschaubild abzunehmen.

## Ziel und Abgrenzung

- Ein Symbol je Bestückung: Betätigung, ein oder zwei Kontakte und der Leuchtmelder nebeneinander im selben Strompfad, ein Betriebsmittel, ein Kennzeichen.
- Nachtrag vom 08.12.2026 («Mach auch noch zwei Kontakte ohne LED»): dieselben Taster und Schalter mit zwei Kontakten gibt es auch ohne Leuchtmelder.
- Nicht Teil: ein Zusammensteller, der die Teile getrennt in verschiedene Strompfade legt und untereinander verweist; Dreh-, Schlüssel- und Not-Halt-Betätigung mit Leuchtmelder; die Farbe der LED (gehört in die Kenndaten).
- Darf nicht passieren: bestehende Taster- und Schaltersymbole ändern sich.

## Wege

1. **Kombinierte Symbole in der Grundbibliothek (gewählt).** Kein neuer Auswertungsweg, keine Schemaänderung.
2. **Zusammensteller mit getrennten Teilen und Querverweisen.** Vom Auftraggeber nicht gewählt (alles soll im selben Pfad stehen).
3. **Ein Symbol mit wählbarer Bestückung.** Ein Symbol hat feste Anschlüsse; wählbare Anschlüsse wären eine Schemaänderung. Verworfen.

## Entwurf

- Zehn Symbole in «Taster und Schalter», Kennbuchstabe S, Version 1, `pathX: 0`, eigene Zeichnung, `unverified`:

| Kennung | Name | Anschlüsse |
|---|---|---|
| `leuchttaster-s` / `leuchtschalter-s` | … Schliesser | 13/14, X1/X2 |
| `leuchttaster-oe` / `leuchtschalter-oe` | … Öffner | 21/22, X1/X2 |
| `leuchttaster-s-s` / `leuchtschalter-s-s` | … Schliesser und Schliesser | 13/14, 23/24, X1/X2 |
| `leuchttaster-s-oe` / `leuchtschalter-s-oe` | … Schliesser und Öffner | 13/14, 21/22, X1/X2 |
| `leuchttaster-oe-oe` / `leuchtschalter-oe-oe` | … Öffner und Öffner | 11/12, 21/22, X1/X2 |

- **Namen:** «Leuchttaster …» und «Leuchtschalter rastend …».
- **Lage:** Kontakt 1 auf der Pfadmitte, jedes weitere Teil 5 mm rechts davon (Polabstand), der Leuchtmelder zuletzt. Alle Anschlüsse bei ±5 mm wie bei den Schaltgliedern.
- **Zeichnung:** Kontakte und Betätigung wie bei Taster («E», Drücken) und rastendem Schalter (Strich mit Rastung). Die gestrichelte Wirklinie reicht von der Betätigung bis zum Schaltstück des letzten Kontakts. Der Leuchtmelder ist ein Kreis von 4 mm mit Kreuz (die Meldeleuchte hat 5 mm; kleiner, damit er im Polabstand neben dem Kontakt Platz hat) und hängt nicht an der Wirklinie.
- **Anschlussnamen:** allein wie bei den bestehenden Tastern (Schliesser 13/14, Öffner 21/22), zu zweit nach Ordnungsziffer. Nach Kenntnis gesetzt, nicht am Normtext geprüft (F-04). X1/X2 sind Pflichtanschlüsse wie bei der Meldeleuchte.
- **Funktion:** wie die Taster keine besondere (`other`): kein Kontaktspiegel, kein Potenzialdurchgang.

## Nachtrag: zwei Kontakte ohne Leuchtmelder

Sechs weitere Symbole in «Taster und Schalter», Kennbuchstabe S, Version 1: dieselbe Zeichnung wie oben, ohne Kreis, Kreuz und X1/X2. Die Anschlussnamen sind dieselben wie mit Leuchtmelder. Die bestehenden Taster und Schalter mit einem Kontakt bleiben unverändert.

| Kennung | Name | Anschlüsse |
|---|---|---|
| `taster-s-s` / `schalter-s-s` | Taster bzw. Schalter rastend Schliesser und Schliesser | 13/14, 23/24 |
| `taster-s-oe` / `schalter-s-oe` | … Schliesser und Öffner | 13/14, 21/22 |
| `taster-oe-oe` / `schalter-oe-oe` | … Öffner und Öffner | 11/12, 21/22 |

## Prüfung

- `packages/shared/test/leuchttaster.test.ts`: Namen, Anschlüsse, Lagen, Leuchtmelder, Wirklinie, Betätigung, Setzen und Verdrahten.
- Vorschaubild `2026-12-08-leuchttaster.png`.
