# Symbole für den Schaltschrank (Paket 2 der Symbolergänzung)

## Zweck

Die Grundbibliothek soll möglichst vollständig werden (Auftraggeber, 02.12.2026). Paket 2 ergänzt die Symbole, die im
Schaltschrank am häufigsten fehlen. Vorlage ist die Liste der Symbolarten aus den drei PDFs (EPLAN IEC_symbol, Siemens
20002, Schaltzeichen); gezeichnet wird alles selbst im kompakten Voltaro-Stil wie Paket 1. Keine Geometrie aus den PDFs.

## Symbole

**Endgültig (Rückmeldung des Auftraggebers 02.12.2026):** Sicherungstrenner, Hauptkontakte 1-polig, Magnetventil,
Magnetbremse, Trennschalter und Leistungsschalter entfallen. Neu dazu: `schluesseltaster` und `drehtaster` (wie die
Schalter, ohne Rastung). Der Schlüsselschalter zeigt ein Schloss (Ring und Trapez mit Welle) nach Vorlage. Die Tabelle
unten ist der ursprüngliche Vorschlag.

| Kennung | Name | Gruppe | Kennbuchstabe (Vorschlag) | Anschlüsse | Darstellung |
|---|---|---|---|---|---|
| `notaus-oe` | Not-Halt Öffner | Taster und Schalter | S | 11/12 | Öffner, Pilzkopf-Betätigung (Halbkreis) an der Wirklinie, Rastung |
| `notaus-s` | Not-Halt Schliesser | Taster und Schalter | S | 13/14 | Schliesser, sonst wie oben |
| `endschalter-s` | Positionsschalter Schliesser | Taster und Schalter | B | 13/14 | Schliesser, kleines Dreieck (Nocke) am Schaltstück |
| `endschalter-oe` | Positionsschalter Öffner | Taster und Schalter | B | 21/22 | Öffner, Dreieck am Schaltstück |
| `schluesselschalter` | Schlüsselschalter | Taster und Schalter | S | 13/14 | Schliesser rastend, Schlüssel-Betätigung |
| `drehschalter` | Drehschalter | Taster und Schalter | S | 13/14 | Schliesser rastend, Dreh-Betätigung (Haken) |
| `trennschalter-3p` | Trennschalter 3-polig | Schaltgeräte | Q | 1–6 | Schliesser mit Querstrich am Festkontakt, Wirklinie, Handantrieb |
| `sicherungstrenner-1p` | Sicherungstrenner 1-polig | Schutzorgane | Q | 1/2 | Schaltstück mit Sicherungskästchen |
| `sicherungstrenner-3p` | Sicherungstrenner 3-polig | Schutzorgane | Q | 1–6 | dasselbe dreipolig mit Wirklinie |
| `leistungsschalter-3p` | Leistungsschalter 3-polig | Schutzorgane | Q | 1–6 | Schliesser mit Kreuz am Festkontakt, Kasten «I>» über die Wirklinie |
| `hauptkontakt-1p` | Hauptkontakt Schliesser 1-polig | Kontakte | Q | 1/2 | wie `hauptkontakte-3p`, ein Pol; Funktion `contact` |
| `hauptkontakt-oe-1p` | Hauptkontakt Öffner 1-polig | Kontakte | Q | 1/2 | Öffner mit Lichtbogenlöschung; Funktion `contact` |
| `ls-2p` | Leitungsschutzschalter 2-polig | Schutzorgane | F | 1/2, 3/4 | wie Paket 1, zwei geschützte Pole |
| `ls-4p` | Leitungsschutzschalter 4-polig | Schutzorgane | F | 1–8 | wie Paket 1, vier geschützte Pole |
| `sicherung-2p` | Sicherung 1P+N | Schutzorgane | F | 1/2, N/N2 | zwei Sicherungen |
| `magnetventil` | Magnetventil | Aktoren | Q | A1/A2 | Spule mit Ventilzeichen (⋈) links |
| `magnetbremse` | Magnetbremse | Aktoren | M | A1/A2 | Spule mit Bremszeichen links |
| `meldeleuchte-blink` | Meldeleuchte blinkend | Meldegeräte | P | X1/X2 | wie `meldeleuchte`, mit Blinkzeichen |

- LS 2P/4P und Sicherung 1P+N kommen als Ausführungen in die bestehenden Familien der Auswahl.
- Not-Halt-, Positions- und Hauptkontakte werden in `FUNCTIONS` eingetragen, wo sie Kontakte eines Geräts sind
  (`hauptkontakt-*` = `contact`). Taster und Schalter bleiben wie heute ohne Funktion.
- Die bestehenden `hauptschalter-3p` (Kreis am Festkontakt) gilt als Lasttrennschalter; kein zweites Symbol.

## Ansätze

1. **Neue Symbole in `library.ts` mit den Hilfsfunktionen aus Paket 1** (gewählt): gleicher Stil, gleiche Tests.
2. Varianten über Parameter eines Symbols (z. B. Betätigungsart als Option): bräuchte Schemaänderung, nicht nötig.
3. Wahlschalter mit mehreren Stellungen und Schaltdiagramm: zu gross für dieses Paket, später eigenes Paket.

## Vorgaben

- Kompakter Look: `pathX: 0`, Polabstand 5 mm, Schaltglieder ±5 mm, Spulen und Leuchten wie die bestehenden.
- Quelle «Voltaro, eigene Zeichnung», `review: 'unverified'`, Version 1 (neu).
- Je Symbol ein Test: Anschlüsse, Gruppe, Kennbuchstabe, Raster, Kennzeichen links der Zeichnung.
- `docs/symbolformat.md` (Anzahl Symbole) und PLAN §13 nachführen; Beispielprojekt bei Bedarf neu erzeugen.

## Kennbuchstaben (entschieden 02.12.2026)

Der Auftraggeber: «nimm die aktuelle Norm», also IEC 81346-2:2019 wie F-03. Positionsschalter B, Not-Halt, Schlüssel- und
Drehschalter S, Trenn-, Sicherungstrenn-, Leistungsschalter und Hauptkontakte Q, Magnetventil Q, Magnetbremse M,
Blinkleuchte P. Die Zuordnung ist nach Kenntnis gesetzt, nicht am Normtext geprüft (F-04). Vorlagenbilder für Not-Halt,
Endschalter und Schlüsselschalter liegen nicht vor; die Formen sind gebräuchliche Darstellung, Sichtprüfung durch den
Auftraggeber vor dem Commit.
