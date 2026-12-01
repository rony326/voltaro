# Switches und Überspannungsableiter: Entwurf

Freigegeben vom Auftraggeber am 01.12.2026. Grundbibliothek, eigene Zeichnung, `unverified`, Version 1. Bestehende Symbole bleiben unverändert.

| Symbol | Kennung | Anschlüsse | Kennbuchstabe |
|---|---|---|---|
| Switch 5 Ports | `basis:switch-5` | oben +, -; unten 1 bis 5 | K |
| Switch 8 Ports | `basis:switch-8` | oben +, -; unten 1 bis 8 | K |
| Überspannungsableiter 3P+N mit Meldekontakt | `basis:ueberspannung-4p-melde` | L1, L2, L3, N, PE, 11, 12, 14 | F |
| Überspannungsableiter 1P+N | `basis:ueberspannung-2p` | L, N, PE | F |
| Überspannungsableiter 1P+N mit Meldekontakt | `basis:ueberspannung-2p-melde` | L, N, PE, 11, 12, 14 | F |

**Wege:** Meldekontakt im Symbol (gewählt) oder getrennter Wechsler, der jedes Mal zugeordnet werden müsste.

**Präzisierung bei der Umsetzung:** 11, 12 und 14 zeigen nach rechts. Oben neben den Phasen gelegen, hätte mehrpoliges Verbinden ab L1, L2, L3 Phasen auf 12 und 14 gelegt.

**Nicht enthalten:** 3P ohne N, PoE, Uplink- und Glasfaserports. Klemmenblöcke folgen als eigenes Paket.
