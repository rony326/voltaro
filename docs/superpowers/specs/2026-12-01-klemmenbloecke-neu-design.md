# Entwurf: Klemmenblöcke

Stand 01.12.2026, vom Auftraggeber mit «weiter» freigegeben (Löschen nimmt die Leiste mit, Vorlagen je Projekt). Ersetzt den Abschnitt «Klemmenblöcke» in `2026-12-01-klemmenbloecke-design.md`. [A] = Auftraggeber, [V] = Vorschlag.

## Ziel

Ein Block besteht aus mehreren Klemmen, einem Kennzeichen und mehreren Potenzialbezeichnungen. Eigene Blöcke entstehen spontan beim Zeichnen. [A]

```
12X4 ┌──┬──┬──┬──┬──┐
     │L1│L2│L3│N │PE│
     └──┴──┴──┴──┴──┘
   VCC 112T Multikocher
```

## Darstellung

- Aneinanderliegende Kästchen, 5 mm breit und 7,5 mm hoch, Name innen. Zu lange Namen werden kleiner, ab 1,5 mm Schrift gekürzt. [V]
- Kennzeichen einmal, links; darunter mittig der Verwendungszweck der Leiste. Beide verschiebbar wie andere Beschriftungen. [A, Verschieben V]
- Anschluss 1 (intern) oben, Anschluss 2 (extern) unten, je in der Mitte des Kästchens. Ein um 180 Grad gedrehter Block hat seine internen Anschlüsse unten; der Text bleibt lesbar. [V]
- Ein nicht belegter externer Anschluss ist kein Fehler. [V]

## Verhalten

- Ein Block ist eine eigene Klemmenleiste (Betriebsmittel X) mit eigenem Kennzeichen nach dem Schema des Projekts. Jedes Kästchen ist eine echte Klemme, ihre Nummer ist der Name (`L1`, `DA+`, `24V`). Klemmenplan, Kabel, Brücken und Reserve gelten unverändert. [V]
- Der Name setzt kein Potenzial; die Farbe kommt von der Leitung. `N` und `PE` ergeben die Klemmenart. [A: Variante A]
- Auswählen, Verschieben, Drehen, Kopieren und Löschen wirken auf den ganzen Block. Nicht spiegelbar, weil sich die Reihenfolge umkehren würde. [V]
- Kopieren erzeugt eine neue Leiste mit neuem Kennzeichen und denselben Klemmennamen. [V]
- Das Löschen eines Blocks löscht seine Darstellung; Leiste und Klemmen bleiben wie bisher im Klemmeneditor. [V]

## Definieren

- «+ Klemmenblock» zuoberst in der Auswahl: Feld «Klemmen» (durch Leerzeichen getrennt), Feld «Verwendungszweck», Vorschau, Knopf «Setzen». Höchstens 50 Klemmen. [V]
- Doppelte Namen im Block werden vor dem Setzen gemeldet. [V]
- Vorlagen: `L N PE`, `L1 L2 L3 PE`, `L1 L2 L3 N PE`; «Als Vorlage speichern» legt den Block beim Projekt ab wie ein Makro. [V]
- Am gesetzten Block (Eigenschaften): Klemme umbenennen, davor oder danach einfügen, verschieben, entfernen. Leitungen bleiben an ihrer Klemme; die übrigen Kästchen rücken nach. Eine Klemme mit Leitung wird nicht still entfernt: Ihre Leitungen bleiben stehen und werden als offen gemeldet. [V]

## Daten

- Darstellungen: je Kästchen eine, wie heute eine Klemme, mit neuem Symbol `basis:klemmenkasten` (Funktion Klemme) und zusätzlich `blockId`, freiwillig. Die Lage der Kästchen folgt aus der Reihenfolge der Leiste und der Lage des Blocks; gespeichert wird sie je Kästchen, die Befehle halten sie zusammen. Gleichzeitiges Einfügen kann zwei Kästchen an dieselbe Stelle legen; die Prüfung meldet es, «Ausrichten» behebt es.
- Neue Befehle in `shared/src/terminal-blocks.ts`, jeder mit geprüftem Umkehrbefehl.
- Keine Migration. Ältere Programmstände zeigen einzelne Kästchen; `MIN_CLIENT_SCHEMA` bleibt.
- Bereits gesetzte Blöcke und Klemmen bleiben, wie sie sind. Die bisherigen Vorlagen «Einspeisung» und «Ausspeisung» entfallen aus der Auswahl. [V]

## Wege

1. **Kästchen sind Klemmen mit gemeinsamer Blockkennung** (vorgeschlagen): Klemmenplan, Netze, mehrpoliges Verbinden und Leitergrenze arbeiten unverändert.
2. Ein Symbol mit vielen Anschlüssen: einfach zu zeichnen, fehlt aber im Klemmenplan.
3. Eine neue Objektart «Block»: sauberste Daten, ändert aber Netze, Prüfungen, Vergleich, Import und Dateiformat.

## Nicht enthalten

Echte Potenziale je Klemme, Mehrstockklemmen im Block, projektübergreifende Vorlagen, Umwandlung alter Blöcke.

## Prüfung

Befehle samt Umkehr und gleichzeitiger Änderung; Klemmenplan, mehrpoliges Verbinden und Kopieren mit Blöcken; Dateiformat hin und zurück; Browser-Test: Block eintippen, setzen, verbinden, Klemme einfügen, verschieben; Sichtprüfung Bildschirm und PDF.

## Umsetzungsstand (01.12.2026)

Umgesetzt: Darstellung, Definieren (Formular mit Vorlagen), Ganzer Block für Auswählen, Verschieben, Kopieren, Löschen mit Leiste, Wenden mit R, Vorlagen als Makro.
Abweichungen vom Entwurf, vom Auftraggeber noch nicht bestätigt:
- Keine gespeicherte `blockId`; die Gruppe folgt aus Leiste und Nachbarschaft (5 mm). Kästchen, die auseinandergerückt werden, bilden getrennte Gruppen, jede mit eigenem Kennzeichen.
- Klemmen am gesetzten Block einfügen, tauschen, umbenennen, entfernen: umgesetzt (`block-edit.ts`, Eigenschaften «Klemmen des Blocks»), nur für Blöcke in einer waagrechten Reihe. Beim Entfernen gehen die Leitungen des Kästchens mit (Hinweis mit «Rückgängig»), nicht «offen stehen». Klemmen, die nur im Klemmeneditor angelegt werden, haben weiterhin kein Kästchen.
- Wenden dreht nur um 180 Grad (intern oben oder unten); 90 Grad und Spiegeln gibt es für Blöcke nicht.
