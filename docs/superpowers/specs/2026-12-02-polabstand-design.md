# Polabstand 5 mm

Freigegeben vom Auftraggeber am 02.12.2026 («das passt alles»).

## Anlass

Klemmenblöcke stehen im Abstand von 5 mm, mehrpolige Geräte und Schienensätze im Abstand von 7,5 mm. Leitungen von einem FI zu einem Block laufen darum schräg zusammen. Der Auftraggeber wählt 5 mm für alles; Loxone-Geräte, Switch und Sensor haben ihn schon.

## Entscheide

1. **Symbole:** Polabstand 7,5 → 5 mm, `version` 2 für LS 1- und 3-polig (auch mit Neutralleitertrenner), Sicherungsgruppe 3 × LS, FI und FI/LS 2- und 4-polig, Sicherung 3-polig, Motorschutz, Überlastrelais, Hauptkontakte, Hauptschalter, alle Überspannungsableiter (PE rückt mit), Drehstrommotor (beide), Frequenzumrichter, Transformator. Zeichnungen werden schmaler, die Höhen bleiben.
2. **Schienen:** `RAIL_PITCH` 750 → 500.
3. **Allpoliges Verbinden:** Versatz ohne Vorgabe durch Geräte 5 statt 7,5 mm.
4. **Klemmenblöcke:** bleiben bei 5 mm.
5. **Bestehende Projekte:** keine Migration. Gesetzte Geräte behalten ihr Symbol (`id@version`), bestehende Schienen ihren Abstand; nur Neues hat 5 mm. Leitungen zwischen altem und neuem Raster laufen schräg. Ein Knopf «Auf 5 mm umstellen» ist nicht Teil dieser Arbeit.
6. Freigegebene Revisionen bleiben unverändert.

## Prüfung

- Test: Polabstand jedes mehrpoligen Grundsymbols = `BLOCK_PITCH` = `RAIL_PITCH`.
- Bild der umgezeichneten Symbole zur Abnahme.
