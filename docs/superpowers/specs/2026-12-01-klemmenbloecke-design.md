# Klemmenblöcke, Waveshare und weitere Überspannungsableiter: Entwurf

Freigegeben vom Auftraggeber am 01.12.2026.

## Klemmenblöcke

LNPE, 3LPE und 3LNPE, je als Einspeisung (extern oben) und Ausspeisung (extern unten). Ein- und Ausspeisung unterscheiden sich nur in Lage und Beschriftung.

**Wege:** Ausschnitt gewöhnlicher Klemmen, platziert wie ein Makro (gewählt: Klemmenplan und Nummerierung wie bisher), oder ein Symbol mit vielen Anschlüssen (fehlte im Klemmenplan).

- Extern ist Anschluss 2; bei der Einspeisung ist die Klemme um 180 Grad gedreht.
- Leiterbezeichnung als freier Text auf der externen Seite, Klemmennummern laufend (L1 als Nummer gäbe doppelte).
- N und PE mit Klemmenart, keine Potenziale.
- Eigene Blöcke sind Makros. Beim Kopieren ging die Klemmenart verloren; der Ausschnitt führt sie nun mit (`terminalKind`, freiwillig).
- Präzisierung bei der Umsetzung: Abstand 17,5 mm; das Kennzeichen gedrehter Klemmen steht links unten, weil es sonst auf der Klemme läge.

## Waveshare

Modbus POE ETH Relay (24964), (B) (27876) und (C) (30544), Anschlüsse aus Herstellerbildern statt Datenblättern (freigegebene Ausnahme). Relaisklemmen nach Lage `CH1.1` bis `CH1.3`, eigene Namen. Kein RS485.

## Überspannungsableiter

Zusätzlich 1P und 3P, je mit und ohne Meldekontakt, gleiche Bausteine wie 1P+N.
