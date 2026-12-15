# Zweite Seite neben dem Blatt (nur Ansicht)

Wunsch des Auftraggebers vom 15.12.2026: Zwei Seiten nebeneinander öffnen, um zwischen Seiten zu referenzieren, ohne hin und her zu springen. Entscheid: Der erste Schritt ist eine **reine Ansicht**; Bearbeiten im zweiten Fenster folgt nur auf Wunsch.

## Befund

- `ProjectView.tsx` rendert genau ein `PageWorkspace` (`key={page.id}`); jeder Sprung (`nav.jump`, Suche, Prüfhinweis) ruft `select(pageId)` und ersetzt die Seite.
- Die Sitzung `ProjectSession` gilt je Projekt, nicht je Seite; `usePage` und `Canvas` arbeiten je Seite. Ein zweites Blatt ist daher ohne Änderung am Datenmodell möglich.
- `Canvas` kennt `snap.readOnly` bereits: kein Bearbeiten, Verweise springen (`nav.jump`), Auswahl bleibt möglich. Freigegebene Seiten laufen schon so (`PageWorkspace`, `lock`).

## Ziel und Abgrenzung

- Eine zweite Seite steht rechts neben dem Blatt, schreibgeschützt, mit eigenem Zoom und Ausschnitt.
- Verweise (Querverweis, Kontaktspiegel, Klemmen) lassen sich wahlweise im zweiten Fenster öffnen.
- Nicht Teil: Bearbeiten im zweiten Fenster, mehr als zwei Fenster, eigene Werkzeuge, Palette, Seitenbereiche oder Kommentare im zweiten Fenster, Doppelansicht auf schmalen Bildschirmen (`useNarrow`).
- Darf nicht passieren: Änderungen über das zweite Fenster; doppelte Sitzung oder doppelte Verbindung zum Server; Verlust von Auswahl oder Werkzeug des ersten Fensters.
- Keine Schemaänderung, keine neue Funktion, kein neuer Befehl, keine neue Route. Die Rechte gelten unverändert (Lesen genügt; der Server prüft wie bisher).

## Entwurf

**Zustand.** `Workspace` hält `secondId: Id | null`. Er liegt nur im Browser (`localStorage`, Schlüssel `voltaro:second`, je Projekt); er wird nicht im Projekt gespeichert und nicht in der Präsenz an andere gemeldet. Ist die Seite gelöscht oder nicht mehr vorhanden, schliesst sich das Fenster still.

**Anzeige.** `SecondPage` (neu, `editor/SecondPage.tsx`) rendert `usePage` und `Canvas` mit erzwungenem `readOnly` (`{ ...snap, readOnly: true, canUndo: false, canRedo: false }`, wie bei freigegebenen Seiten), dazu ein Kopf mit «Nummer Name» der Seite, «Tauschen» und «Schliessen». Die Seitenbereiche rechts gehören weiter zum ersten Fenster. Die Hauptfläche teilt sich in zwei gleich breite Spalten; die Seitenbereiche bleiben einklappbar (heute Voreinstellung eingeklappt).

**Öffnen.**
1. Kontextmenü der Seite im Baum: «Daneben öffnen».
2. Im Blatt: Umschalt-Klick auf einen Verweis öffnet das Ziel im zweiten Fenster, ohne das erste zu verlassen; ein einfacher Klick springt wie bisher.
3. «Tauschen» vertauscht die beiden Seiten; «Schliessen» schliesst das zweite Fenster.

**Navigation.** `Navigation` bekommt `jumpSecond(pageId, element)`: setzt `secondId` und `focus` des zweiten Fensters. Im zweiten Fenster springt ein einfacher Klick auf einen Verweis dort weiter; Umschalt-Klick springt im ersten Fenster. Sprünge aus Suche und Prüfung gehen wie bisher ins erste Fenster.

**Getrennt je Fenster.** Auswahl, Zoom, Ausschnitt (`useViewport`) und Tastatur. Tastaturkürzel und Palette gelten nur im ersten Fenster; das zweite nimmt nur Pfeiltasten, Zoom und Esc.

**Gleiche Seite.** Ist die Seite im zweiten Fenster dieselbe wie im ersten, zeigt das zweite Fenster sie ohnehin getrennt (nützlich für zwei Ausschnitte); kein Sonderfall.

**Leistung.** Eine zweite `usePage` je Seite liest ihr Seitendokument über dieselbe Sitzung (`session.open`), also ohne neue Verbindung. Zu messen: Bildzeit mit zwei grossen Seiten (`scripts/make-large.ts`).

## Tests

- Vitest: Hilfsfunktionen für den Zustand (`secondId` lesen, schreiben, bei fehlender Seite verwerfen).
- e2e: Seite daneben öffnen; das zweite Blatt ist nicht bearbeitbar (Platzieren, Löschen, Verschieben ohne Wirkung); Umschalt-Klick auf einen Querverweis öffnet das Ziel daneben, das erste Blatt bleibt; Tauschen und Schliessen; ein Betrachter sieht beides.

## Offene Punkte (bitte entscheiden)

1. **Umschalt-Klick** für «im zweiten Fenster öffnen»: einverstanden, oder lieber ein Eintrag im Kontextmenü des Verweises?
2. **Breite:** gleich breit, oder soll sich die Trennlinie ziehen lassen?
3. **Zustand merken:** das zweite Fenster bleibt nach dem Neuladen offen (Vorschlag), oder beginnt jede Sitzung einfach?
4. **Bearbeiten im zweiten Fenster** ist bewusst nicht Teil; Vorschlag, es erst nach der Abnahme anzugehen.
