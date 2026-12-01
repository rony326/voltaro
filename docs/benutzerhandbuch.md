# Benutzerhandbuch

## Anmelden und Projekte

Mit E-Mail und Passwort anmelden, oder über den Knopf «Mit … anmelden», falls eingerichtet. Das eigene Passwort ändert man oben unter «Passwort ändern».

In der Projektliste entsteht ein neues Projekt, oder man liest eine Projektdatei ein. Eine Projektdatei wird immer zu einem **neuen** Projekt.

## Rollen

| Rolle | Darf |
|---|---|
| Admin | alles, auch Mitglieder verwalten |
| Bearbeiter | zeichnen, kommentieren, Versionsstände sichern, einreichen, neue Revision eröffnen, wiederherstellen |
| Prüfer | kommentieren, freigeben, zurückweisen |
| Leser | ansehen und exportieren |

## Aufbau eines Projekts

Anlage (`=A1`) → Schrank (`+S1`) → Seiten. Links im Projektbaum anlegen, umsortieren und löschen. Rechts stehen die Eigenschaften des gewählten Objekts, darunter die Prüfungen. Ein Klick auf einen Hinweis führt zur Stelle.

### Projektbaum nach Standort

- In den Eigenschaften eines Schranks lassen sich unter «Standort» freiwillig **Gebäude**, **Gebäudeteil** und **Raum** eintragen. Bereits verwendete Werte werden vorgeschlagen.
- Der Umschalter über dem Baum wechselt zwischen «nach Anlage» und «nach Standort»; die Wahl merkt sich der Browser.
- «nach Standort» gliedert nach Gebäude, Gebäudeteil und Raum; leere Ebenen werden übersprungen. Schränke ohne jede Angabe stehen unter «Ohne Standort» am Schluss. Bei mehreren Anlagen steht deren Kennzeichen beim Schrank.
- In dieser Ansicht lassen sich Schränke und Seiten wählen und öffnen. Angelegt, umsortiert und gelöscht wird in der Ansicht «nach Anlage».
- Kennzeichen und Verweise ändern sich durch den Standort nicht.

## Oberfläche

- Das dunkle Erscheinungsbild folgt der Einstellung des Betriebssystems. Zeichenblatt und PDF bleiben weiss.
- Gelöschtes (Anlagen, Schränke, Seiten, Klemmen, Kabel, Legenden) lässt sich im Hinweis am unteren Rand sofort zurückholen, auch später mit «Rückgängig», solange das Projekt offen ist. Das Löschen einer **Bibliothek** ist endgültig und fragt vorher nach.

## Zeichnen

| Taste | Wirkung |
|---|---|
| V, W, T | Auswählen, Verbinden, Text |
| R, X | Drehen, Spiegeln |
| Entf, Pfeile | Löschen, Verschieben um 2,5 mm |
| Strg+C, Strg+V, Strg+A | Kopieren, Einfügen, alles auswählen |
| Strg+Z, Strg+Y | Eigene Änderung rückgängig, wiederholen |
| Mausrad, Leertaste+Ziehen, F | Zoomen, Verschieben, Blatt einpassen |

- Symbol links wählen oder suchen, auf das Blatt klicken.
- **Zeile mittig, Spalte mittig:** Zwei Schalter in der Werkzeugleiste, anfangs aus und je Browser gemerkt. Beim Platzieren (auch Einfügen und Text) und beim Verschieben mit der Maus rastet der Einfügepunkt (bei mehrpoligen Geräten der erste Pol) auf die Mitte der Zeile bzw. Spalte, auf 2,5 mm gerundet. Die ausgeschaltete Richtung rastet wie gewohnt; ausserhalb des Zeichenfelds gilt das nächste Feld, ohne Zeilen im Heftrand bleibt die Höhe beim Raster. Beim Verschieben rastet das angefasste Element ein, die übrige Auswahl wandert um denselben Betrag. Bei einem eingefügten Ausschnitt mit mehreren Elementen ist der Einfügepunkt seine linke obere Ecke. Pfeiltasten verschieben weiterhin um 2,5 mm; wer eine Leitung oder Schiene anfasst, verschiebt wie ohne Schalter.
- **Verbinden:** Anschluss oder Leitung anklicken, bei Bedarf Zwischenpunkte setzen, Ziel anklicken. Doppelklick oder Eingabetaste endet frei.
- **Mehrere Leitungen am selben Anschluss** (auch an einer Klemme): Die zuerst gezogene läuft normal, jede weitere läuft wie durchgeschlauft auf den letzten 2,5 mm schräg in den Anschluss, ohne Verbindungspunkt. Dazu rückt ihr erstes Teilstück um 2,5 mm (jede weitere auf derselben Seite um 2,5 mm mehr) zur Seite, bevorzugt zur Abbiegung hin. Läge sie dort auf einer fremden Leitung, einer Schiene oder einem fremden Anschluss oder endete sie darauf, weicht sie weiter, auf die Gegenseite oder um 1,25 mm aus; ist nirgends Platz, bleibt sie auf ihrem Weg und erhält den Verbindungspunkt. Reine Kreuzungen sind zulässig; eine gerade Leitung springt kurz vor ihrem anderen Ende rechtwinklig zurück. Je Leitung unter «Eigenschaften», «Am Anschluss»: «Vorgabe», «Punkt» (wie ohne Abschlaufen, mit Punkt an der Trennstelle) oder «durchgeschlauft» (läuft schräg, auch wenn sie die erste ist; stehen alle so, bleibt die erste normal). Die Einstellung gilt für beide Enden. Ein Abzweig mitten auf einer Leitung bleibt ein Punkt. Reine Darstellung: Netzliste und Klemmenplan ändern sich nicht. Bestehende Zeichnungen sehen damit anders aus als bisher (Bildschirm und neu erzeugtes PDF), weil die Vorgabe auch für sie gilt; freigegebene Revisionen bleiben unverändert.
- **Fadenkreuz:** Beim Verbinden, Platzieren (auch Einfügen) und Verschieben laufen zwei dünne Linien durch den Mauszeiger über das Blatt, gerastet auf 2,5 mm (beim Platzieren durch den Einfügepunkt, also bei eingeschaltetem Schalter durch die Feldmitte). Im PDF erscheinen sie nicht.
- **Leitungen auseinanderziehen:** Im Werkzeug «Auswählen» ein Teilstück anfassen und quer zu seiner Richtung ziehen. Die Enden bleiben angeschlossen, Verbindungspunkte und Abgriffe bleiben stehen; beim ersten und letzten Teilstück entsteht am Ende eine neue Ecke. Ein Klick ohne Ziehen wählt nur aus. Sind zusammen mit der Leitung Symbole, Punkte, Texte oder Schienen gewählt, verschiebt das Ziehen wie bisher die Auswahl. «Verlauf zurücksetzen» unter «Eigenschaften» stellt die selbsttätige Führung wieder her.
- **Beschriftungen verschieben:** Kennzeichen, Anschlussbezeichnungen, Querverweise (auch der Potenzialname an einer Abbruchstelle), jede Zeile des Kontaktspiegels und der Rückverweis am Kontakt lassen sich im Werkzeug «Auswählen» einzeln mit der Maus ziehen, unabhängig vom Symbol, in Schritten von 0,5 mm. Erst ab 3 Bildschirmpunkten Bewegung wird gezogen; ein Klick auf einen Verweis springt wie bisher zum Ziel, mit Umschalt wirkt der Klick wie auf dem Symbol. Die Verschiebung gilt je Darstellung und je Text, wandert beim Verschieben des Symbols mit und bleibt beim Drehen in Blattrichtung gleich. Bildschirm und PDF zeigen dasselbe; Kopieren, Einfügen und Makros nehmen sie mit. Texte innerhalb der Symbolzeichnung (etwa im Gerätekasten) bleiben fest, ebenso Leitungs- und Schienenbeschriftungen. «Beschriftungen zurücksetzen» unter «Eigenschaften» stellt alle Texte der gewählten Symbole in einem Schritt an ihre Vorgabelage zurück. Zwei Personen können gleichzeitig verschiedene Texte verschieben, ohne dass etwas verloren geht.
- Eine markierte Gruppe lässt sich als Makro speichern.
- **Gerätekasten** für beliebige Geräte mit frei benannten Anschlüssen.

## Bezeichnungen und Verweise

- Kennzeichen entstehen selbsttätig (Standard `-{page}{letter}{path}`, unter «Einstellungen» oder je Schrank änderbar). Von Hand Gesetztes ist **fixiert** und wird beim Neunummerieren nicht verändert. «Fixierung aufheben» gibt es wieder frei.
- **Spule und Kontakt:** beim Kontakt unter «Betriebsmittel» das Schütz oder Relais wählen. Der Kontaktspiegel erscheint selbst.
- **Verwendungszweck:** freier Text zum Betriebsmittel, direkt unter dem Kennzeichen (bei Klemmen unter «Angaben zum Betriebsmittel»). Er steht in der Auswahl «Betriebsmittel» hinter der Bezeichnung (`-105K3 · Audio ELA`); «Betriebsmittel suchen» findet Bezeichnung und Zweck. Auf dem Schema erscheint er nicht.
- **Anschlussnummern der Kontakte:** Wird ein Öffner, Schliesser (auch verzögert) oder Wechsler einem Gerät zugeordnet (auch «Eigenes Betriebsmittel»), erhält er die kleinste freie Ordnungsziffer dieses Geräts über alle Seiten, dahinter die Funktionsziffer: Öffner 1/2, Schliesser 3/4, Wechsler 1/2/4, verzögerter Öffner 5/6, verzögerter Schliesser 7/8. Beispiel: 11/12, 21/22, 33/34, 41/42/44; ab der zehnten Ziffer 103/104. Löschen oder Lösen eines Kontakts ändert die anderen nicht. Von Hand gesetzte Nummern bleiben fixiert und belegen ihre Ziffer. Hauptkontakte bleiben unverändert. Doppelte Nummern an einem Gerät meldet die Prüfung; «Anschlüsse neu nummerieren» beim Gerät zählt die automatischen Nummern in Blattreihenfolge neu, mit Vorschau.
- **Zeitrelais und Schrittschalter:** In der Grundbibliothek unter «Schütze und Relais» liegen Relais ansprechverzögert, rückfallverzögert, ansprech- und rückfallverzögert sowie der Schrittschalter (Stromstossrelais), unter «Kontakte» die ansprech- und rückfallverzögerten Schliesser und Öffner. Alle verhalten sich wie Spule und Kontakt: Kontaktspiegel, Rückverweis und Anschlussnummern. Beispiel: Öffner, ansprechverzögerter Schliesser, rückfallverzögerter Öffner ergibt 11/12, 27/28, 35/36. Die Darstellung ist ungeprüft.
- **Abbruchstellen:** Symbol setzen, «Ziel suchen», «Ziel anklicken» oder Freitext. Ein Klick auf den blauen Verweis springt zum Ziel.
- **Tabellen:** Werte gesammelt bearbeiten, suchen und ersetzen, CSV ein- und ausgeben.

## Klemmen und Kabel

- Ein Klemmensymbol legt eine Klemme in der zuletzt angelegten Leiste des Schranks an.
- **Anschluss 2 (unten) ist extern, Anschluss 1 intern.**
- «Klemmen»: Reihenfolge, Nummern, PE/N, Stockwerke, Brücken, Reserve, Klemmenplan als PDF.
- «Kabel»: Kabel und Adern verwalten. Belegt wird eine Ader in den Eigenschaften der Verbindung.

## Dokumentation und Drucken

- «Projektdaten»: Angaben für Deckblatt und Schriftfeld, Logo, Revisionen, Schriftfeldvorlage.
- Der Standort eines Schranks steht in der Schriftfeldvorlage als `{building}`, `{section}` und `{room}` zur Verfügung. Das Deckblatt des Schranks führt ausgefüllte Angaben auf.
- «Legenden»: Schrank und Legende wählen, Angaben direkt in der Tabelle ergänzen, Spalten anpassen, als PDF oder CSV ausgeben.
- «Listen»: Stückliste und Kabelliste.
- «Drucken / PDF»: Schränke und Bestandteile wählen. Massstabsgetreu mit «Tatsächliche Grösse» (100 %) drucken.

## Zusammenarbeit

- Alle sehen Änderungen sofort, dazu Zeiger und Auswahl der anderen.
- Setzen zwei Personen gleichzeitig denselben Wert, bleiben **beide** erhalten. Der Hinweis «gleichzeitig gesetzt» fragt, welcher gilt.
- «Protokoll» zeigt, wer wann was geändert hat.

## Ohne Netz arbeiten

Die Oberfläche startet auch ohne Netz (nur über HTTPS), sofern das Projekt die lokale Kopie erlaubt. Verfügbar ist, was auf diesem Gerät schon geöffnet war. Oben steht «Offline»; Änderungen werden beim nächsten Verbinden übertragen.

Nimmt der Server Änderungen nicht an (Schrank inzwischen freigegeben, Schreibrecht entzogen), erscheint eine Meldung:

1. **«Lokalen Stand sichern»** speichert, was auf dem Gerät vorliegt, als Projektdatei. Eingelesen wird daraus ein eigenes Projekt zum Vergleichen.
2. **«Lokale Änderungen verwerfen»** löscht sie auf dem Gerät. Wer das nicht tut, behält sie; sie werden eingespielt, sobald der Server sie wieder annimmt.

**Abmelden löscht alle lokalen Kopien**, auch nicht übertragene Änderungen (mit Rückfrage).

## Kommentare

Zur Seite oder zum ausgewählten Element, im rechten Bereich. Offene Kommentare erscheinen als Marke in der Zeichnung; «Kommentare» zeigt alle mit Sprung zur Stelle. Offline verfasste werden später gesendet.

## Prüfung und Freigabe

1. Bearbeiter: «Prüfung», beim Schrank Index und Änderungstext angeben, «Zur Prüfung einreichen».
2. Prüfer oder Admin: «Freigeben» oder mit Grund «Zurückweisen». Hat sich der Schrank inzwischen geändert, ist neu einzureichen.
3. Danach sind Seiten und Betriebsmittel des Schranks gesperrt. Die Revision ist unveränderlich und als PDF und Projektdatei abrufbar.
4. Weiterarbeiten: «Neue Revision eröffnen».

Potenziale, Kabel, Projektdaten und Verweise aus anderen Schränken bleiben änderbar. «Abweichung prüfen» zeigt, was sich dadurch unterscheidet.

**Versionsstände** sichern jederzeit das ganze Projekt. «Vergleichen» zeigt Unterschiede je Objekt und je Seite, «Wiederherstellen» schreibt den alten Stand als neue Änderung und sichert vorher den jetzigen.

## Bibliotheken

- Eingebaut: Grundbibliothek, KNX, Loxone. **Alle Darstellungen sind fachlich ungeprüft.**
- **Loxone:** Anschlüsse aus den Datenblättern abgelesen, **nicht gegengeprüft**. Beim ausgewählten Symbol steht unter «Quelle» die Artikelnummer des Datenblatts und wie sicher die Angaben sind. «Nach Aderfarbe oder Foto» heisst: Im Datenblatt stehen keine Klemmennamen. Vor dem Verdrahten mit dem Datenblatt vergleichen. `.1`/`.2` und `+`/`-` unterscheiden zwei Klemmen eines Paars. Funk- und Steckergeräte haben keine Anschlüsse.
- **KNX:** nur die Spannungsversorgung, Anschlüsse Platzhalter.
- QElectroTech-Symbole erscheinen als eigene Bibliothek, wenn die Administration sie geladen hat.
- Eigene Bibliotheken: Symbole zeichnen oder aus SVG übernehmen, als Datei weitergeben. Die Suche in Serverbibliotheken braucht eine Verbindung.

## Projektdatei

«Projektdatei exportieren» sichert das Projekt samt verwendeten Symbolen. **Nicht** enthalten sind Mitglieder, Kommentare, Versionsstände und Revisionen.
