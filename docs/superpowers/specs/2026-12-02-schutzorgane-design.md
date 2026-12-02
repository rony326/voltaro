# Schutzorgane neu zeichnen (Paket 1 der Symbolergänzung)

## Zweck

LS, FI und FI/LS der Grundbibliothek entsprechen nicht der in der Schweiz gelehrten Schema-Darstellung. Der
Auftraggeber hat Vorlagen geliefert (Bilder im Gespräch vom 02.12.2026, Schulungsunterlagen EIT Basel). Danach werden
die Symbole im Voltaro-Stil neu gezeichnet. Das ist Paket 1. Die weiteren Pakete ergänzen die fehlenden Symbole aus
den drei PDFs (EPLAN IEC_symbol, Siemens 20002, Schaltzeichen).

## Darstellung nach Vorlage

| Teil | Darstellung |
|---|---|
| Festkontakt | senkrechter Strich bis −2 mm, **ohne Kreuz** |
| Schaltstück | wie Schliesser (`makeContact`) |
| Schaltschloss | abgestufte Klinke links am oberen Teil des Schaltstücks: waagrecht weg, Stufe nach unten, Stufe nach oben, Ende schräg nach links unten |
| Auslösepfeil | Pfeil vom unteren Teil des Schaltstücks schräg nach links unten (LS, FI und FI/LS) |
| Fehlerstromauslöser | Querstrich mit kurzem Schwanz (⊣) an der Pfeilspitze (nur FI und FI/LS) |
| Überlast-/Kurzschlussauslöser | werden nicht gezeichnet (das bisherige lose Kästchen entfällt) |
| Bemessungswerte (13A C, 30mA) | keine Geometrie, gehören in die Gerätedaten |

- **LS:** Schliesser, Schaltschloss, Auslösepfeil.
- **FI:** Schliesser, Auslösepfeil, Fehlerstromauslöser (kein Schaltschloss).
- **FI/LS:** Schliesser, Schaltschloss, Auslösepfeil, Fehlerstromauslöser.

Bei mehrpoligen Geräten bekommt jeder Pol ein Schaltstück. Schaltschloss, Auslösepfeil und Fehlerstromauslöser gibt es nur einmal, am
ersten Pol. Die gestrichelte Wirklinie verbindet alle Schaltstücke. Der N-Pol schaltet über sie mit; der bisherige
Handtrenner `neutralLink` entfällt. Die Sicherungsgruppe `ls-3x1p` hat je Pol ein eigenes Schaltschloss mit
Auslösepfeil und keine Wirklinie.

## Betroffene Symbole

`ls-1p`, `ls-3p`, `ls-1p-nt`, `ls-3p-nt`, `ls-3x1p`, `fi-2p`, `fi-4p`, `fils-2p`, `fils-4p`. Der Motorschutzschalter
und das Überlastrelais bleiben, wie sie sind (keine Vorlage, keine Beanstandung).

## Ansätze

1. **Neu zeichnen, Anschlüsse unverändert, Version erhöhen** (gewählt). Bestehende Pläne behalten Anschlüsse und
   Verbindungen. Die Version muss steigen, weil Projekte Symbole unter `id@version` speichern.
2. Neue Kennungen neben den alten: Das verdoppelt die Bibliothek und lässt die falschen Symbole stehen.
3. Auslöser ausführlich nach IEC zeichnen (Bimetall, Magnetauslöser): Das entspricht nicht den Vorlagen.

## Vorgaben

- Kompakter Look: `pathX: 0`, Polabstand 5 mm, Anschlüsse ±5 mm, Koordinaten auf 1/100 mm.
- Schaltschloss und Pfeil ragen nach links. Deshalb rückt das Kennzeichen (`tagX`) so weit nach links,
  dass es nichts überdeckt.
- Quelle bleibt «Voltaro, eigene Zeichnung», Prüfstatus `unverified`.
- Ein Test prüft je Symbol, dass Anschlüsse und Namen unverändert sind und die Version gestiegen ist.

## Lizenz

Die EPLAN-PDF ist eine geschützte Bibliothek. Sie dient nur als Liste der Symbolarten. Es wird keine Geometrie
übernommen. Das wird in PLAN §13 festgehalten.

## Dem Umsetzenden überlassen

Masse der Klinke und des Pfeils innerhalb des Rasters, solange sie zu den Vorlagen passen und zwischen ±5 mm bleiben.
