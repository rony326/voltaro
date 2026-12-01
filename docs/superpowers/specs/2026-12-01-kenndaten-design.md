# Entwurf: Kenndaten am Betriebsmittel mit Standardwerten

Stand 01.12.2026, vom Auftraggeber freigegeben (Werte für FI/LS bestätigt, Schmelzsicherungen und Diazed DI nachträglich verlangt). [A] = Auftraggeber, [V] = Vorschlag.

## Ziel

Am Betriebsmittel lässt sich ein Wert «Kenndaten» (z. B. `C13`, `40 A / 30 mA / Typ A`, `NH00 gG 100 A`) aus Standardwerten wählen oder frei eintippen, und er steht auf dem Schema am Betriebsmittel. [A] Vor allem für Leitungsschutzschalter, FI, FI/LS und Schmelzsicherungen. [A]

Nicht Teil davon: neue Symbole (Neutralleitertrenner, FI und FI/LS in 2- und 4-polig, Gruppe aus einpoligen LS), Vorschläge für Motorschutz und andere Geräte.

## Verhalten

- Neues Feld `rating` («Kenndaten») in den Angaben zum Betriebsmittel, Mehrwertfeld, flach gespeichert wie die übrigen Angaben. «Typ» bleibt die Herstellertypnummer der Stückliste. [V]
- Eingabe mit Dropdown (Vorschläge), eigener Text bleibt möglich. Vorschläge = Standardwerte der Symbolart plus bereits im Projekt für diese Symbolart verwendete Werte. [A, Zusatz V]
- Auf dem Schema steht der Wert unter dem Kennzeichen, als verschiebbare Beschriftung wie die anderen (Schlüssel `rating`, im PDF, im Vergleich, im Dateiformat). Ohne Wert erscheint nichts. Mehrere Darstellungen desselben Betriebsmittels zeigen ihn je an der Darstellung mit Kennzeichen. [V]
- Auch wählbar als Spalte in Legenden und als Spalte «Kenndaten» in der Stückliste. [V]

## Standardwerte (Auftraggeber bestätigt; Normwerte der Schmelzsicherungen aus dem Gedächtnis, **ungeprüft**, in PLAN §13)

- **Leitungsschutzschalter** (`ls-1p`, `ls-3p`): B und C mit 6, 10, 13, 16, 20, 25, 32, 40 A (`B16`, `C13`), dazu `D16`, `K16`.
- **FI** (`fi-4p`): `25 A / 30 mA`, `40 A / 30 mA`, `63 A / 30 mA`, `40 A / 300 mA`, `63 A / 300 mA`, je mit `/ Typ A`, `/ Typ F`, `/ Typ B`.
- **FI/LS** (`fils-2p`): `B10`, `B13`, `B16`, `C10`, `C13`, `C16` je `/ 30 mA / Typ A`.
- **Schmelzsicherungen** (`sicherung`, `sicherung-3p`), Form `<Bauform> <Klasse> <Strom> A`, Klasse gG; zusätzlich aM nur für NH:

| Bauform | Strombereich (A) |
|---|---|
| Diazed DI | 2, 4, 6, 10, 16, 20, 25 (Bereich wie DII angenommen) |
| Diazed DII | 2, 4, 6, 10, 16, 20, 25 |
| Diazed DIII | 35, 50, 63 |
| Diazed DIV | 80, 100 |
| Neozed D01 | 2, 4, 6, 10, 13, 16 |
| Neozed D02 | 20, 25, 35, 50, 63 |
| Neozed D03 | 80, 100 |
| NH00 und NH0 | 6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160 |
| NH1 | 80, 100, 125, 160, 200, 224, 250 |
| NH2 | 125, 160, 200, 224, 250, 315, 355, 400 |
| NH3 | 315, 400, 500, 630 |

## Daten und Verträglichkeit

Zusätzliches Feld am Betriebsmittel (Schrankdokument), keine Migration, `SCHEMA_VERSION` und `MIN_CLIENT_SCHEMA` bleiben; ältere Programmstände ignorieren das Feld in den Betriebsmitteln; eine Legende mit Spalte «Kenndaten» wird von Programmständen vor dieser Version nicht angezeigt. Der Seitenauszug bleibt unverändert, die Anzeige kommt aus den Betriebsmitteldaten, die die Seitenzeichnung schon erhält. Vorschläge liegen in `shared` als Tabelle nach Symbolkennung (ohne Version), nicht im Symbol.
