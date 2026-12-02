# Verwendungszweck an der Klemme aus dem Schutzorgan

Entwurf vom 02.12.2026. Entscheide des Auftraggebers: Text ist der **Verwendungszweck**; die Klemme findet ihr Schutzorgan **über die Leitung**; ein **eigener Text je Klemme** übersteuert.

## Zweck

Eine Klemme, die an einem LS hängt, trägt dessen Verwendungszweck («Steckdosen Küche»), ohne ihn abzutippen. Ändert sich der Text am LS, folgt die Klemme.

## Regeln

- **Abgeleitet, nicht gespeichert:** Der Zweck einer Klemme wird in der Auswertung (`refs/`) berechnet.
- **Suche über die Leitung:** von jedem Anschluss jeder Darstellung der Klemme aus, über Verbindungspunkte (wie im Seitenauszug), durch weitere Klemmen (beide Anschlüsse sind ein Leiter) und durch verknüpfte Abbruchstellen, auch auf andere Seiten. Nicht durch Schienen und nicht durch andere Geräte (Schütz, Relais …).
- **Schutzorgan** heisst: Symbol der Gruppe «Schutzorgane» (LS, FI, FI/LS, Sicherungen …). Die Suche endet am ersten auf jedem Weg; dessen Verwendungszweck gilt, auch wenn er leer ist.
- Mehrere verschiedene Zwecke (Klemme an zwei Schutzorganen): alle, in Blattreihenfolge, mit « / » getrennt.
- **Eigener Text:** neues Feld «Verwendungszweck» je Klemme (Mehrwertfeld, flach gespeichert wie die Angaben am Betriebsmittel). Ist es gefüllt, gilt es; leer gilt wieder der abgeleitete Text. Der Verwendungszweck der ganzen Klemmenleiste bzw. des Blocks bleibt unverändert.

## Anzeige

- **Schema:** bei einer einzelnen Klemme rechts neben ihr als verschiebbare Beschriftung (Schlüssel `purpose`). Kästchen eines Klemmenblocks zeigen ihn im Schema nicht (5 mm breit, kein Platz); dort nur im Klemmenplan und in den Eigenschaften.
- **Klemmenblock** (Ergänzung vom 02.12.2026): Ist der Verwendungszweck der Leiste leer, steht an seiner Stelle, mittig unter dem Block, der Zweck seiner Kästchen (jeweils eigener Text oder abgeleiteter, in Kästchenreihenfolge, gleiche einmal, mit « / » getrennt; Kästchen ohne Zweck zählen nicht). Ein eigener Text der Leiste übersteuert. Im Feld «Verwendungszweck» der Blockeigenschaften erscheint der übernommene Text als Platzhalter.
- **Klemmenplan:** neue Spalte «Zweck» am Ende; dafür werden «Externes Ziel» und «Internes Ziel» je 2 cm schmaler.
- **Eigenschaften der Klemme:** Feld «Verwendungszweck», leer mit dem abgeleiteten Text als Platzhalter.
- **Schnellsuche:** findet Klemmen auch nach ihrem Zweck.

## Schema

`terminals` erhält das Mehrwertfeld `purpose` (flach, `isLazyField`). Schemaversion 11 → 12, Migration ohne Umformung, Testdatei `fixtures/v11.voltaro`; `MIN_CLIENT_SCHEMA` bleibt (ältere Stände ignorieren das Feld). `EXTRACT_VERSION` bleibt: Der Zweck liegt im Schrankdokument, nicht im Seitenauszug.

## Prüfung

Unit-Tests: Ableitung direkt, über Verbindungspunkt, über zweite Klemme, über Abbruchstelle auf eine andere Seite, nicht über Schiene und Schütz, eigener Text übersteuert, leerer eigener Text gibt frei, zwei Schutzorgane; Klemmenplan-Spalte; Migration. Browsertest: LS mit Zweck, Klemme anschliessen, Text erscheint bei der Klemme; eigener Text übersteuert.
