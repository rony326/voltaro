# Kanalwahl am Kontakt

Auftraggeber, 02.12.2026: «Ich möchte beim Kontakt das Relais von Loxone oder anderen Geräten wie WAGO 750 oder LOGO auswählen können; die Kontakte wie 13/14 sollen sich dann auf den Kontakt vom Gerät anpassen, also Q1.1 und Q1.2.»

## Entscheide (Auftraggeber, 02.12.2026)
- Waveshare: weglassen (Klemmen `.1` bis `.3` ungeprüft).
- Wechsler: ja, ein Wechsler nimmt einen Wechslerkanal.
- Öffner an einem reinen Schliesser-Relais (Loxone): sperren.
- Neue Kanalträger nur Siemens LOGO! und WAGO 750.

## Verhalten
- Schliesser, Öffner und Wechsler, die einem Gerät mit Kanälen zugeordnet sind, zeigen das Feld «Kanal». Die Liste enthält nur Kanäle, die zum Symbol passen:
  - Schliesser: Relaiskanäle und Digitalausgänge mit zwei Klemmen; bei einem Wechslerkanal gemeinsamer Anschluss und Schliesser (11/14).
  - Öffner: nur Wechslerkanäle, gemeinsamer Anschluss und Öffner (11/12).
  - Wechsler: nur Wechslerkanäle, alle drei Klemmen.
  - Kanalkontakt: wie bisher alle Kanäle.
- Die Wahl setzt die Anschlussnamen von Hand; die Nummerierung (13/14) überschreibt sie nicht. «Kein Kanal» entfernt die Namen und vergibt wieder die nächste freie Nummer.
- Spiegel am Gerät und Rückverweis am Kontakt wie bisher.
- Doppelt belegte Kanäle meldet `contact-duplicate`, verglichen wird der Kanal (ein gemeinsamer Anschluss zweier Kanäle ist kein Doppel).

## Kanäle der neuen Träger
- **LOGO!:** `Qn.1`/`Qn.2` Relais, `Qn` Digitalausgang, `In` Digitaleingang. Analogmodule ohne Kanäle.
- **WAGO 750:** `k DI n`, `DI n`, `DI` Digitaleingänge; `k DO n`, `DO n` Digitalausgänge; `DO n.1`/`DO n.2` (750-528) Digitalausgang mit zwei Klemmen; `n3`/`n4` Relais n (Schliesser, 750-513, -515); `n1`/`n2`/`n4` Relais n als Wechsler (750-514, -517, -538). 750-523 und Analogmodule ohne Kanäle.
