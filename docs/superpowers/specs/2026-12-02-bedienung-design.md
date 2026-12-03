# Bedienung am Blatt: weniger Klicks, Platz für das Schema

Stand 02.12.2026. Entwurfsbilder: `2026-12-02-bedienung-schnellfenster.png` (Zustand 1) und
`2026-12-02-bedienung-suche.png` (Zustand 2), vom Auftraggeber mit «Mach den Entwurf so» freigegeben.

## Zweck

Der Auftraggeber empfindet die Bedienung neben dem Blatt als umständlich. Seine Beispiele:

1. Nach dem Setzen eines LS muss er rechts scrollen, aufklappen und alles eintragen. Der Rechtsklick ist schneller,
   wirkt mit der langen Liste aber nicht intuitiv.
2. Für ein Loxone-Bauteil muss er erst die Bibliothek wechseln, die Gruppe aufklappen, anklicken und ins Blatt ziehen.
3. Die Eigenschaften rechts sind dauernd da, auch wenn er sie nicht braucht.
4. Ein Text wird erst mit Enter oder beim Verlassen des Felds übernommen.

Ziel: Die häufigen Abläufe (Symbol finden, setzen, Kennzeichen und Kenndaten eintragen) gehen direkt am Blatt, mit
wenigen Klicks; die Seitenbereiche nehmen nur Platz, wenn man sie braucht.

## Nicht-Ziele

- Keine Tastatur-Befehlsleiste («ls c13» tippen); möglich als späteres Paket (Ansatz B).
- Kein neues Farbthema, keine neue Schrift.
- Keine Änderung an Datenmodell, Befehlen, Schema oder PDF. Reine Oberfläche in `packages/client` plus Texte in
  `packages/shared` (UI-Texte liegen zentral dort).
- Ansicht unter 900 px Breite (eine Spalte) bleibt, wie sie ist.

## Ansätze

- **A, Arbeiten direkt am Blatt** (gewählt): Schnellfenster am Symbol, Texte sofort übernehmen, einklappbare
  Seitenbereiche, eine Symbolliste über alle Bibliotheken mit Favoriten.
- B, Tastatur-Befehlsleiste: am schnellsten für Geübte, aber ungewohnt; später zusätzlich möglich.
- C, nur Spalten einklappbar und verbreiterbar: wenig Aufwand, die Klicks bleiben.

## Umsetzung in vier Paketen (Reihenfolge des Auftraggebers)

Jedes Paket ist für sich lauffähig, getestet und wird einzeln abgenommen (kurze Vorschau, dann Merge).

### Paket 1: Schnellfenster am Symbol

Heute: `editor/RatingMenu.tsx` öffnet per Rechtsklick, nur für Symbole der Gruppe «Schutzorgane» und nur im
Auswahlwerkzeug (`Canvas.tsx`, `contextMenu`). Es zeigt Kenndaten in Schritten, das Kenndatenfeld und fünf Angaben
(Beschriftung, Verwendungszweck, Typ, Hersteller, Artikelnummer) untereinander.

Neu:
- Gilt für jedes Betriebsmittel (Platzierung mit `deviceId`), nicht nur Schutzorgane. Klemmen und Symbole ohne
  Betriebsmittel öffnen es nicht.
- Öffnet sich **nach dem Setzen** eines Symbols automatisch neben dem gesetzten Symbol (das zuletzt gesetzte, wenn
  das Werkzeug «Symbol» weiterläuft), und **per Rechtsklick** in jedem Werkzeug.
- Inhalt, in dieser Reihenfolge: Titel «‹Kennzeichen› ‹Symbolname›»; Feld **Kennzeichen**; **Kenndaten als Knöpfe**
  (die Vorschläge aus `useRatingChoices`, höchstens eine Zeile plus «…», der gewählte hervorgehoben; «…» öffnet die
  heutigen Kenndaten-Schritte bzw. das freie Feld); Feld **Funktion** (heutiges Feld `purpose`, Anzeige «Funktion»).
  Symbole ohne Kenndaten-Vorschläge zeigen keine Knopfzeile.
- Fusszeile: Hinweis «Text erscheint sofort · Esc schliesst» und Verweis **«Alle Eigenschaften ›»**, der die
  Eigenschaften rechts aufklappt (Paket 3; bis dahin scrollt er zum Bereich) und das Fenster schliesst.
- Fokus beim Öffnen nach dem Setzen: im Feld Funktion, wenn Kennzeichen automatisch vergeben ist; Tab wechselt
  zwischen den Feldern. Esc oder Klick daneben schliesst, Fokus zurück aufs Blatt. Ein weiterer Klick ins Blatt mit
  dem Werkzeug «Symbol» setzt das nächste Symbol und schliesst das Fenster (es öffnet sich beim neuen Symbol wieder).
- Klemmt sich wie heute in den sichtbaren Bereich; überdeckt das gesetzte Symbol nicht (rechts davon, sonst links).
- Nur Leserecht: Fenster zeigt Werte, ohne Eingabe.

### Paket 2: Text sofort übernehmen

Betrifft `MvField.tsx`, `ValueInput.tsx` und das Textfeld in `editor/ElementDetails.tsx` (freie Texte), damit auch
das Schnellfenster.

- Während der Eingabe wird der Text nach **0,4 s Tipp-Pause** übernommen (wie heute beim Verlassen), ausserdem beim
  Verlassen und mit Enter. Der Text erscheint damit praktisch sofort am Blatt und bei den anderen.
- **Esc** stellt den Wert her, den das Feld beim Betreten hatte (eine Übernahme zurück auf diesen Wert, falls schon
  etwas übernommen wurde).
- **Rückgängig:** Alle Übernahmen eines Felds während einer Eingabe (Betreten bis Verlassen) sind **ein** Schritt.
  Dafür braucht der Verlauf in `session.ts` ein Zusammenfassen aufeinanderfolgender Befehle desselben Ziels
  (gleiche Art, Id, Feld) innerhalb einer Eingabe.
- Unverändert: Anzeige «wird von … bearbeitet», Hinweis «inzwischen geändert» (Ausgangswert ist nach jeder eigenen
  Übernahme der übernommene Wert), Konfliktauswahl, Pflichtwerte (leer wird nicht übernommen), Begründung bei
  doppeltem Kennzeichen (die Prüfung erscheint nach der Übernahme wie heute).
- Vereinfachung gegenüber dem Entwurfsbild: Die grüne «noch nicht verteilt»-Vorschau entfällt, weil der Text nach
  0,4 s ohnehin übernommen ist.

### Paket 3: Seitenbereiche einklappbar

Heute (Seite offen): drei feste Spalten in `ProjectView.tsx`/`PageWorkspace.tsx` (`.work.drawing-open`): Baum
14–17 rem | Werkzeugleiste, Symbolauswahl 13 rem und Blatt | rechts Eigenschaften, Kommentare, Prüfungen
untereinander (16–20 rem).

Neu:
- **Rechts:** eingeklappt eine schmale Leiste (etwa 2 rem) mit drei senkrechten Reitern «Eigenschaften»,
  «Kommentare», «Prüfungen (n)». Klick auf einen Reiter klappt aus und zeigt **nur diesen Bereich** (Tabs statt
  untereinander). Ausgeklappt oben die drei Tabs, unten «‹ Einklappen»; Esc im Bereich klappt ein.
  Doppelklick auf ein Symbol und «Alle Eigenschaften ›» klappen «Eigenschaften» aus.
- **Links:** der Seitenbaum ebenso als Leiste mit Reiter «Seiten»; ausgeklappt wie heute.
- Die Symbolauswahl bleibt sichtbar, solange das Blatt offen und Bearbeiten erlaubt ist.
- Zustand je Benutzer im Browser gemerkt (`localStorage`, mit try/catch wie die übrigen Merker der Auswahl).
  Voreinstellung: beide eingeklappt.
- Neue Prüfmeldungen klappen nichts auf; der Reiter zeigt die Anzahl.
- Ohne offene Seite (Projektansicht) bleibt das heutige Spaltenbild.

### Paket 4: Eine Symbolliste über alle Bibliotheken

Heute (`editor/Palette.tsx`, `palette-state.ts`): Auswahl der Bibliothek per Liste, Suche über die eingebauten
Bibliotheken (`searchLibraries`), eigene/importierte Bibliotheken über den Server (`/libraries/:id/symbols?q=`),
«Zuletzt verwendet» (`readUsed`, `recentSymbols`), klappbare Gruppen, Ausführungen.

Neu:
- **Keine Bibliothekswahl mehr.** Ohne Suche: oben «★ Favoriten», dann «Zuletzt verwendet», dann «Alle Gruppen»
  aller Bibliotheken; jede Gruppe trägt rechts ein kleines Schild mit der Bibliothek (Basis, Loxone, WAGO …).
- **Suche** über alle Bibliotheken zugleich, Treffer nach Bibliothek gruppiert (Überschrift je Bibliothek). Eigene
  und importierte Bibliotheken werden mitgesucht (Serveranfrage je Bibliothek wie heute, gebündelt); bei vielen
  Treffern «n weitere Treffer ▸» je Bibliothek.
- **Favoriten:** Stern am Eintrag (bei Hover und beim gewählten Eintrag sichtbar) setzt bzw. löscht den Favoriten.
  Gespeichert je Benutzer im Browser wie «Zuletzt verwendet»; fehlt ein Favorit (Bibliothek weg), wird er nicht
  angezeigt.
- **Ein Klick** auf einen Eintrag nimmt das Symbol an den Mauszeiger (heutiges Werkzeug «Symbol»); Ziehen ins Blatt
  bleibt möglich. Hinweis oben am Blatt: «‹Name› hängt am Mauszeiger · Klick setzt weitere · Esc beendet».
- Ausführungen (Familien wie LS 1P/3P), Makros und Klemmenblöcke bleiben wie heute erreichbar.

## Vorgaben

- UI-Texte nur in `packages/shared` (`texts.ts`), Deutsch, Schweizer Rechtschreibung, kein ß.
- Keine neue Abhängigkeit, keine CDN, keine Telemetrie.
- Bestehende Tastenkürzel und Werkzeuge bleiben; e2e-Tests (`e2e/`) werden angepasst, wo sie Bibliothekswahl,
  Rechtsklick-Fenster oder die rechte Spalte voraussetzen.
- Barrierefreiheit wie heute: Reiter und Fenster mit Rollen und Namen, Fokusführung, Esc.
- Je Paket: Komponententests (Vitest, `packages/client/test`) und ein e2e-Ablauf für den Kernweg
  (z. B. «LS setzen, C13 wählen, Funktion tippen, ohne Enter auf ein anderes Symbol klicken: Text steht am Blatt»).

## Dem Umsetzenden überlassen

Genaue Masse und Abstände, Wortlaut der Hinweise innerhalb der Vorgaben, Aufbau der Komponenten, wie das
Zusammenfassen im Verlauf technisch gelöst wird, solange Rückgängig ein Schritt je Eingabe bleibt.

## Nachtrag Paket 1 (02.12.2026, vom Auftraggeber mit «Ja und ja» entschieden)

- **Funktion am Blatt:** Die Annahme oben («Verwendungszweck steht schon heute am Blatt») war falsch; gezeichnet
  wurden nur Kennzeichen und Kenndaten. Neu steht der Verwendungszweck (Anzeige «Funktion») am Blatt und im PDF unter
  den Kenndaten (ohne Kenndaten direkt unter dem Kennzeichen), gleiche Schrift, eigener Beschriftungsschlüssel
  `purpose`, verschiebbar wie die Kenndaten. Nicht bei Klemmen und Klemmenblock-Kästchen. Bestehende Projekte mit
  ausgefülltem Verwendungszweck zeigen ihn danach ebenfalls. Damit entfällt für diesen Punkt das Nicht-Ziel «keine
  Änderung am PDF».
- **Schnellfenster ohne Statuszeilen:** Die Zeilen «Automatischer Vorschlag» bzw. «Von Hand gesetzt und fixiert /
  Fixierung aufheben» entfallen im Schnellfenster; Hinweise zu Konflikten, gleichzeitiger Bearbeitung und doppelten
  Kennzeichen bleiben. In den Eigenschaften bleibt alles wie bisher.

## Nachtrag 2 (Schlussprüfung Paket 1)

- **Funktion umbrechen:** Der Verwendungszweck am Blatt ist keine einzelne unbegrenzte Zeile mehr. Er bricht mit
  derselben Regel wie die Kenndaten um (`wrapWords`, `RATING_LINE`), höchstens drei Zeilen; braucht der Text mehr,
  endet die dritte Zeile mit «…». Alle Zeilen tragen den Schlüssel `purpose`, stehen `RATING_GAP` auseinander und
  wandern gemeinsam. Das Hindernis der Leitungsführung folgt, da es aus `placementShapes` kommt.
- **Lage des Schnellfensters:** Das Fenster steht unter dem gezeichneten Symbol (Bildschirmrahmen des Elements),
  linksbündig, 12 px Abstand; fehlt unten der Platz, darüber; danach in den sichtbaren Bereich geklemmt
  (`quickMenuPos`). Gilt gleich für den Rechtsklick (Rahmen des Symbols, nicht die Mausposition). Das nächste
  Symbol lässt sich so rechts oder links davon setzen, ohne vom Fenster verdeckt zu werden.

## Stand Paket 3 (03.12.2026)

Umgesetzt und vom Auftraggeber abgenommen (Commit `f7ffc6a`). Abweichung vom Entwurf: Der Doppelklick klappt «Eigenschaften» anhand der Auswahl aus, nicht anhand des Elements unter dem Zeiger (das Blatt hält den Zeiger fest). Offen bleibt Paket 4.
