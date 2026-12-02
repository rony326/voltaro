# Loxone: Aussehen nach Muster und Kanalzuordnung

Auftraggeber, 02.12.2026: Muster `2026-11-30-loxone-muster.svg` gilt für das Aussehen (angenommen am 30.11.2026). Zur Kanalzuordnung: «Relais Kanal 1 an einem Miniserver einem Kontakt in einem Strompfad zuordnen können. Dieser soll analog einem Relaiskontakt mit Spule angezeigt werden.» Die Zuordnung gilt für alle Kanalarten, auch DMX4ALL.

## Absicht
Loxone-Geräte sehen aus wie im Muster. Ein Kanal des Geräts (Relaisausgang, Eingang, Analogkanal, Dimmerkanal, DMX-Kanal) lässt sich einem Kontakt im Strompfad zuordnen, mit Verweisen in beide Richtungen wie bei Spule und Kontakt.

## Teil 1: Aussehen
- Gestrichelter Rahmen, Anschlussgruppen mit farbigem Balken (grün Versorgung und Digitaleingänge, blau Link, rot Relais, grau Analog, schwarz Bus) und Gruppenname (Power, Link, Tree, Digital In …), Pfeilschild mit der Funktion (KNX, DALI, Relay, Miniserver …), Kennzeichen links oben, Name darunter, Schliesser-Zeichen zwischen den Klemmen der Relaisausgänge.
- Masse und Gruppierung wie im Muster (1:1, 5-mm-Raster). Die Gruppen stehen im Symbol; Anschlussnamen und Lage der Anschlüsse bleiben (keine neue Anschlussbelegung, `version` nur erhöhen, wenn sich Anschlüsse ändern).
  - **Nachtrag, Entscheid des Auftraggebers vom 02.12.2026:** Die Lage der Anschlüsse folgt dem Muster (Seite und Position ändern sich, darum `version` 3). Anschlussnamen und Kennungen bleiben, jede Kennung beim selben Anschluss wie in Version 2.
- Gilt für alle Loxone-Symbole der Bibliothek und, wo sinnvoll, für die DMX4ALL-Gerätekästen (gleiche Mittel, kein Muster dafür: einfache Variante mit Gruppen ohne Pfeilschild).

## Teil 2: Kanalzuordnung (Weg A, vom Auftraggeber am 02.12.2026 bestätigt)
- Ein **Kanalkontakt** ist eine weitere Darstellung desselben Betriebsmittels, gezeichnet als Schliesser mit zwei Anschlüssen, gesetzt im Strompfad der Last.
- Der Kanal wird am Kontakt gewählt (Detailbereich «Kanal»): Liste der Kanäle des Geräts, aus den Anschlüssen der Gerätebibliothek abgeleitet (Q1 = Q1.1/Q1.2, I1, AI1 = AI1+/AI1−, AQ1, DMX-Kanal …). Gewählt wird durch Setzen der Anschlussnamen der Darstellung (`pinNames`), nicht durch neue Datenstruktur.
- Anzeige wie bei Spule und Kontakt: Am Kontakt steht der Verweis auf das Gerät «(Seite.Pfad)»; am Gerät steht je Kanalkontakt eine Zeile «Q1.1/Q1.2  Seite.Pfad» (Spiegel). Klick springt.
- Doppelt vergebene Kanäle (zwei Kontakte auf Q1) meldet die vorhandene Prüfung (`contact-duplicate`).
- Kanalarten: Relaisausgang, Digitaleingang, Analogeingang, Analogausgang/Dimmerkanal, DMX-Kanal (DMX4ALL). Es genügt ein Kontaktsymbol; die Kanalart ergibt sich aus der Wahl des Kanals.

## Nicht-Ziele
Kein neuer Verweistyp im Datenmodell (Weg B verworfen), keine Verknüpfung mit Programmierung/Loxone Config, keine Prüfung der Last, keine neuen Geräte.

## Ansätze
(A) Kanalkontakt als Darstellung desselben Geräts mit den vorhandenen Spiegeln (gewählt; kaum neue Datenstruktur). (B) Kanal als Feld an normalem Kontakt mit neuem Verweistyp in `refs.ts` (verworfen: grösserer Eingriff ins Datenmodell). (C) Nur das Aussehen: erfüllt die Zuordnung nicht.

## Dem Bauenden überlassen
- Welche Funktion die Loxone-Kästen im Spiegel haben (`keyFunction`/`FUNCTIONS`): Der Spiegel hängt an der Funktion «Spule»; Nebenwirkungen auf automatische Kennzeichen und die Kontaktnummerierung (13/14 …) sind zu prüfen, sie dürfen die Kanalnamen nicht überschreiben.
- Zeichnen der Pfeilschilder, Balken und Gruppennamen aus einer Beschreibung je Gerät (Gruppen als Daten in `vendor-loxone.ts`).
- Seitenauszug: neue Funktion «Kanalkontakt» berücksichtigen (`keyFunction`, `EXTRACT_VERSION` falls nötig).
