# Netzteile und Zähler: Entwurf

Freigegeben vom Auftraggeber am 01.12.2026.

**Ziel:** 59 Gerätekästen für Netzteile und Zähler in einer eingebauten Bibliothek, damit Typ und Klemmen im Plan und in der Stückliste ohne Handarbeit stimmen. Alle `unverified`, Version 1.

**Nicht enthalten:** Stromwandler zum Shelly, Durchleitung der Aderfarbe durch Zähler, Beispielprojekt, Geräte ohne bereitgestelltes Datenblatt, Logos.

**Quellen:** nur die bereitgestellten Datenblätter (ausserhalb des Repos, nie committen). Übernommen werden Bezeichnungen und Anschlussnamen.

## Wege

| Weg | Folge |
|---|---|
| **Ein Symbol je Typ (gewählt)** | Stückliste und Suche zeigen den Typ ohne Handeingabe |
| Ein Symbol je Klemmenbild | kurze Palette, Typ von Hand |
| Ein Symbol je Serie | falsch: TOP1 und TOP3 haben je nach Typ zwei oder drei Minusklemmen |

## Gliederung

Bibliothek «Netzteile und Zähler».

| Kategorie | Symbole | Kennbuchstabe |
|---|---|---|
| Zähler Eastron | SDM630-Modbus, -Mbus, -MT, -Std, -Pulse | B |
| Zähler Shelly | Pro 3EM | B |
| Netzteile Pulse (EGSTON) | N1hFSW5 6 24V | T |
| Netzteile Weidmüller PRO MAX, MAX3, TOP1, TOP2, TOP3 | 11, 4, 20, 5, 12 | T |

Kennung `<hersteller>:<typ>` in Kleinbuchstaben (`weidmueller:pro-top1-120w-24v-5a-ex`), Name mit Hersteller davor und Typ wie im Datenblatt.

## Anschlüsse

| Gerät | oben | unten |
|---|---|---|
| PRO MAX | L, N, PE | +, +, -, -, -, 11, 12, 14 |
| PRO MAX3 | L1, L2, L3, PE | wie PRO MAX |
| TOP1 | L, N, PE | 1+, 2+, 1-, 2-, je nach Typ 3-, dann 14, 13, I/O |
| TOP2 | L1, L2, PE | 1+, 2+, 1-, 2-, 14, 13, I/O |
| TOP3 | L1, L2, L3, PE | wie TOP1 |
| Pulse | L, N | -, + |
| Shelly Pro 3EM | C, N, A, B | IA, IB, IC, IN, LAN |
| SDM630 | 1 bis 4, Bus, Impuls | 5 bis 8 |

- SDM630: Klemmen 1 bis 8 wie aufgedruckt, weil die Zuordnung zu L1 bis N vom Netz abhängt. Bus `B, A, G` (Modbus, Std, MT) beziehungsweise `bus1, bus2` (Mbus, schlecht lesbar, in der Quelle vermerkt). Impulsausgänge tragen im Blatt nur Zeichen; `P1 -`, `P1 +`, `P2 -`, `P2 +` sind eigene Namen. Unbeschriftete Klemmen entfallen, ebenso der nur gezeichnete SDM630-2T.
- Shelly: `LAN` steht nicht in der Klemmenlegende, das Handbuch beschreibt den Anschluss.
- Weidmüller: Die Nummer im Dateinamen ist die der Anleitung. Die Quelle nennt Artikel und Anleitung samt Ausgabe.
- Vom PRO TOP3 240W 24V 10A ohne CO und vom PRO MAX 240W 24V 10A liegt kein Blatt vor; sie fehlen.

## Eingriffe

Neu `packages/shared/src/vendor-power.ts` und `packages/shared/test/vendor-power.test.ts`. Kleinste Änderungen in `vendor.ts`, `texts.ts`, `Palette.tsx`, Handbuch und `PLAN.md`. Nichts an Farben.
