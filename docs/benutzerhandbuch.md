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

### Anlage, Schrank und Standort

- Die **Anlage** gliedert nach der Funktion: was zusammen eine Aufgabe erfüllt.
- Der **Schrank** (im Kennzeichen `+`) ist das, was gebaut und dokumentiert wird: ein Verteiler oder Schaltschrank mit eigenen Seiten, Klemmenleisten und eigener Blattfolge.
- **Gebäude, Gebäudeteil und Raum** sagen, wo der Schrank steht. Sie sind Angaben am Schrank, keine Ebenen im Kennzeichen.

Beispiel: Ein Betrieb hat ein Wohnhaus und eine Halle.

| Anlage | Schrank | Gebäude | Gebäudeteil | Raum |
|---|---|---|---|---|
| `=A1` Energieverteilung | `+S1` Hauptverteiler | Wohnhaus | Keller | Technikraum |
| `=A1` Energieverteilung | `+S2` Unterverteiler | Halle | Erdgeschoss | Elektroraum |
| `=A2` Gebäudeautomation | `+S1` Automationsverteiler | Wohnhaus | Keller | Technikraum |

Ein Verteiler wird also als Schrank angelegt, das Gebäude als Standort eingetragen. «nach Standort» zeigt dann Wohnhaus und Halle als Gliederung, während die Kennzeichen (`=A1+S2`) gleich bleiben. Soll das Gebäude selbst im Kennzeichen stehen, kann man dafür eine Anlage anlegen; Voltaro schreibt das nicht vor.

### Projektbaum nach Standort

- In den Eigenschaften eines Schranks lassen sich unter «Standort» freiwillig **Gebäude**, **Gebäudeteil** und **Raum** eintragen. Bereits verwendete Werte werden vorgeschlagen.
- Der Umschalter über dem Baum wechselt zwischen «nach Anlage» und «nach Standort»; die Wahl merkt sich der Browser.
- «nach Standort» gliedert nach Gebäude, Gebäudeteil und Raum; leere Ebenen werden übersprungen. Schränke ohne jede Angabe stehen unter «Ohne Standort» am Schluss. Bei mehreren Anlagen steht deren Kennzeichen beim Schrank.
- In dieser Ansicht lassen sich Schränke und Seiten wählen und öffnen. Angelegt, umsortiert und gelöscht wird in der Ansicht «nach Anlage».
- Kennzeichen und Verweise ändern sich durch den Standort nicht.

## Oberfläche

- Das dunkle Erscheinungsbild folgt der Einstellung des Betriebssystems. Zeichenblatt und PDF bleiben weiss.
- **Schnellsuche:** **Strg+K** (Mac ⌘K) oder «Suchen» in der Kopfzeile. Gefunden werden Betriebsmittel (Kennzeichen mit oder ohne `-`, auch mit Anlage und Schrank, Verwendungszweck, Kenndaten wie «C13», Symbolname), Klemmen (`-X1:3` oder `X1 3`), Seiten (Nummer, Name), Schränke, Potenziale (`L1`, `24V`) und Kabel. Genaue Treffer stehen vor solchen, die mit dem Begriff beginnen, dann solche, die ihn enthalten; bei Gleichstand der Schrank der offenen Seite zuerst. ↑/↓ wählt, Enter springt hin (Seite öffnen, Element wählen; ein Betriebsmittel an seiner Hauptdarstellung, ein Potenzial an seiner ersten Stelle, ein Kabel öffnet die Kabelliste), Esc schliesst. Höchstens 50 Treffer; auch offline und mit Leserecht.
- Gelöschtes (Anlagen, Schränke, Seiten, Klemmen, Kabel, Legenden) lässt sich im Hinweis am unteren Rand sofort zurückholen, auch später mit «Rückgängig», solange das Projekt offen ist. Das Löschen einer **Bibliothek** ist endgültig und fragt vorher nach.

## Zeichnen

| Taste | Wirkung |
|---|---|
| V, W, S, T | Auswählen, Verbinden, Schiene, Text |
| 1 bis 5, 0 | beim Verbinden: Polzahl; 0 = wie das Gerät |
| R, X | Drehen, Spiegeln |
| Entf, Pfeile | Löschen, Verschieben um 2,5 mm |
| Strg+C, Strg+V, Strg+A | Kopieren, Einfügen, alles auswählen |
| Strg+Z, Strg+Y | Eigene Änderung rückgängig, wiederholen |
| Mausrad, Leertaste+Ziehen, F | Zoomen, Verschieben, Blatt einpassen |
| Zwei Finger (Touch) | Zoomen und Verschieben zugleich; was der erste Finger begonnen hat, gilt nicht |
| Spreizen auf dem Trackpad | Zoomen unter dem Zeiger (Strg+Rad, feiner als das Mausrad) |

- Symbol links wählen oder suchen, auf das Blatt klicken.
- **Zeile mittig, Spalte mittig:** Zwei Schalter in der Werkzeugleiste, anfangs aus und je Browser gemerkt. Sie wirken beim Platzieren (samt Vorschau, auch Einfügen und Text) und beim Verschieben mit der Maus; Feldmitten werden auf 2,5 mm gerundet. **Zeile mittig** rastet den Einfügepunkt auf die Mitte der Zeile. **Spalte mittig** rastet bei Symbolen deren **Pfadmitte** auf die Mitte der Spalte. Die Symbole der Grundbibliothek, die Klemmenblöcke und die Gerätekästen (Netzteile, Zähler, Loxone und übrige Herstellergeräte ausser den WAGO-Fronten) geben ihre Pfadmitte selbst an: Ein Drehstromgerät steht damit genau mittig, die Pole liegen auf festen Plätzen ab Pfadmitte (L1 −5, L2 0, L3 +5, N +10, PE +15 mm; einpolig auf der Mitte, 1P+N bei 0 und +5 mm), und die Pole übereinanderliegender Geräte stehen genau untereinander. Bei einem Klemmenblock bestimmt **nur die erste Klemme** den festen Platz: Beginnt er mit `L1`, `L2`, `L3` oder `L` (gross oder klein geschrieben), steht diese Klemme auf ihrem Platz, die übrigen folgen im Abstand von 5 mm (`L1 L2 L3 N PE` trifft so alle Plätze, bei `L1 N PE` steht `N` aber auf 0 mm, nicht auf +10 mm); sonst steht der Block mittig. Symbole ohne Pfadmitte (importierte QElectroTech- und SVG-Symbole, WAGO-Fronten und Symbole, die vor dieser Umstellung ins Projekt kamen) rasten wie bisher den linkesten Anschluss, und zwar den linkesten unter jenen, die nach Drehen und Spiegeln nach oben oder unten zeigen, sonst den linkesten überhaupt; ohne Anschluss (auch bei Texten und Verbindungspunkten) den Einfügepunkt. **Bereits gesetzte Symbole bleiben, wo sie sind**: Sie behalten ihre Fassung (`id@version`) und ihre Lage; erst ein neu gesetztes Symbol steht mittig. Die ausgeschaltete Richtung rastet wie gewohnt; ausserhalb des Zeichenfelds gilt das nächste Feld, ohne Zeilen im Heftrand bleibt die Höhe beim Raster. Beim Verschieben rastet das angefasste Element ein, die übrige Auswahl wandert um denselben Betrag. Bei einem eingefügten Ausschnitt mit mehreren Elementen ist der Einfügepunkt seine linke obere Ecke; für die Spalte zählt die linkeste Pfadmitte seiner Symbole (Kästchen eines Klemmenblocks nur, wenn kein anderes Symbol eine Pfadmitte hat; ein kopierter Block rastet dann wie frisch gesetzt), ohne Pfadmitte der linkeste solche Anschluss aller Symbole des Ausschnitts. Pfeiltasten verschieben weiterhin um 2,5 mm; wer eine Leitung oder Schiene anfasst, verschiebt wie ohne Schalter.
- **Rückfragen:** Wo etwas nicht ohne Weiteres rückgängig geht (Bibliothek löschen, Stand wiederherstellen, Pfadanzahl ändern, lokale Kopie verwerfen, Abmelden mit nicht übertragenen Änderungen), fragt ein eigenes Fenster. Der Knopf nennt die Handlung («Löschen», «Ändern»); der Fokus steht auf «Abbrechen», Esc und ein Klick daneben brechen ab. Der Gerätekasten fragt Name und Anschlüsse in einem Fenster.
- **Verbinden:** Anschluss oder Leitung anklicken, bei Bedarf Zwischenpunkte setzen, Ziel anklicken. Doppelklick oder Eingabetaste endet frei.
- **Leitungsführung:** Eine neue Leitung sucht ihren Weg selbst (schon in der Vorschau): Sie verlässt jeden Anschluss zuerst in seiner Richtung, führt nicht durch Symbole, Kennzeichen, Kenndaten, Verwendungszweck, den Zweck neben Klemmen und Klemmenblöcken, Anschlussnamen und Texte, läuft nicht auf anderen Leitungen, Schienen oder Rahmen entlang und macht möglichst wenige Knicke; Kreuzen ist erlaubt. Wo die gewohnte Führung (Querstück auf halber Höhe) diese Regeln einhält, bleibt sie. Gesetzte Zwischenpunkte werden der Reihe nach angefahren. Beim mehrpoligen Verbinden wird der erste Pol gesucht, die übrigen laufen parallel; wo das nicht geht, sucht jeder Pol für sich. Findet sich kein Weg (etwa ein eingeschlossener Anschluss), gilt die einfache Führung wie früher. Wird ein Symbol verschoben, gedreht oder gespiegelt, suchen seine selbsttätig geführten Leitungen beim Loslassen neu; während des Ziehens zeigt die Vorschau sie einfach geführt. Wer ein Teilstück zieht, führt die Leitung von Hand; sie bleibt dann, wie sie ist. **Bestehende Leitungen** aus der Zeit vor dieser Funktion und freigegebene Revisionen bleiben unverändert; «Verlauf zurücksetzen» unter «Eigenschaften» (bei Leitungen mit Zwischenpunkten und bei bestehenden Leitungen) sucht ihren Weg neu und stellt sie um.
- **Höchstens zwei Leiter** je Geräteanschluss und je Klemmenseite (Vorgabe des Auftraggebers mit Verweis auf die NIN; der Wortlaut ist nicht geprüft). Am vollen Anschluss zeigt der Editor beim Verbinden eine rote Marke und «Anschluss belegt (2 Leiter)»; eine dritte Leitung wird nicht angenommen, auch nicht über einen Klick auf das Leitungsende dort. Eine begonnene Leitung bleibt dabei am Zeiger, auch wenn der Anfang voll ist (etwa nach Wechsel auf 1 Pol oder weil jemand anderes ihn inzwischen belegt hat); die Marke steht dann dort. Beim mehrpoligen Verbinden werden volle Pole nicht gezeichnet, die übrigen schon. Schienen, Abgriffe und Verbindungspunkte sind unbegrenzt, ein Abzweig mitten auf einer Leitung bleibt erlaubt. Entsteht trotzdem eine Überbelegung (gleichzeitiges Arbeiten, Einfügen eines schon überbelegten Ausschnitts, bestehende Zeichnungen), bleibt alles erhalten; die Prüfung meldet «Mehr als 2 Leiter an …», bei Klemmen «Klemme … ist mehrfach belegt», dort über alle Seiten gezählt.
- **Zwei Leitungen am selben Anschluss** (auch an einer Klemme): Die zuerst gezogene läuft normal, die zweite läuft wie durchgeschlauft auf den letzten 2,5 mm schräg in den Anschluss, ohne Verbindungspunkt. Dazu rückt ihr erstes Teilstück um 2,5 mm (jede weitere auf derselben Seite um 2,5 mm mehr) zur Seite, bevorzugt zur Abbiegung hin. Läge sie dort auf einer fremden Leitung, einer Schiene oder einem fremden Anschluss oder endete sie darauf, weicht sie weiter, auf die Gegenseite oder um 1,25 mm aus; ist nirgends Platz, bleibt sie auf ihrem Weg und erhält den Verbindungspunkt. Reine Kreuzungen sind zulässig; eine gerade Leitung springt kurz vor ihrem anderen Ende rechtwinklig zurück. Je Leitung unter «Eigenschaften», «Am Anschluss»: «Vorgabe», «Punkt» (wie ohne Abschlaufen, mit Punkt an der Trennstelle) oder «durchgeschlauft» (läuft schräg, auch wenn sie die erste ist; stehen alle so, bleibt die erste normal). Die Einstellung gilt für beide Enden. Ein Abzweig mitten auf einer Leitung bleibt ein Punkt. Reine Darstellung: Netzliste und Klemmenplan ändern sich nicht. Bestehende Zeichnungen sehen damit anders aus als bisher (Bildschirm und neu erzeugtes PDF), weil die Vorgabe auch für sie gilt; freigegebene Revisionen bleiben unverändert.
- **Fadenkreuz:** Beim Verbinden, Platzieren (auch Einfügen, Schiene und Text) und Verschieben laufen zwei dünne Linien durch den Mauszeiger über das Blatt, gerastet auf 2,5 mm (beim Platzieren durch den Einfügepunkt, bei eingeschaltetem Schalter durch die Feldmitte, mit «Spalte mittig» also senkrecht durch die eingerastete Pfadmitte bzw. den eingerasteten Anschluss; beim Schienenwerkzeug durch die Höhe der obersten Schiene). Im PDF erscheinen sie nicht.
- **Leitungen auseinanderziehen:** Im Werkzeug «Auswählen» ein Teilstück anfassen und quer zu seiner Richtung ziehen. Die Enden bleiben angeschlossen, Verbindungspunkte bleiben stehen; beim ersten und letzten Teilstück entsteht am Ende eine neue Ecke. Endet das Teilstück an einem **Schienenabgriff** und wird es waagrecht gezogen, wandert der Abgriff auf der Schiene mit, höchstens bis zu ihrem Ende; weitere Leitungen am selben Abgriff bleiben angeschlossen, ihr senkrechtes Stück dort wandert mit. «Rückgängig» nimmt alles in einem Schritt zurück. Ein Klick ohne Ziehen wählt nur aus. Sind zusammen mit der Leitung Symbole, Punkte, Texte oder Schienen gewählt, verschiebt das Ziehen wie bisher die Auswahl. «Verlauf zurücksetzen» unter «Eigenschaften» stellt die selbsttätige Führung wieder her (siehe «Leitungsführung»).
- **Schnellfenster:** Zu jedem Betriebsmittel (nicht zu Klemmen) gibt es ein kleines Fenster. Es öffnet sich nach dem Setzen eines einzelnen Symbols (der Cursor steht gleich im Feld «Funktion») und per Rechtsklick auf ein Symbol, in jedem Werkzeug; beim Verbinden einer Leitung öffnet der Rechtsklick nichts. Das Fenster steht unter dem Symbol, linksbündig, damit die nächste Stelle frei bleibt; fehlt unten der Platz, darüber. Es zeigt: das **Kennzeichen**, die **Kenndaten** als Reihe von Schaltflächen (ein Klick setzt den Wert; «…» zeigt weitere Werte und die Schritte der Kenndaten, dazu ein Freitextfeld), die **Funktion** (der Verwendungszweck) und unten «Alle Eigenschaften ›», das zu den Eigenschaften springt. Text im Feld erscheint nach einer kurzen Tipp-Pause von etwa 0,4 s am Blatt und bei den anderen; Enter ist nicht nötig. **Esc** im Feld stellt den Wert wieder her, den das Feld beim Betreten hatte (ein automatischer Wert bleibt automatisch, es bleibt kein leerer Rückgängig-Schritt zurück), und schliesst dann das Fenster; ein Klick daneben übernimmt den getippten Text noch. «Rückgängig» nimmt alles, was in einem Feld in einem Zug getippt wurde, in einem Schritt zurück. Hat jemand den Wert inzwischen geändert, übernimmt das Feld nichts von selbst, sondern zeigt den Hinweis «inzwischen geändert». **Escape** wirkt in drei Stufen: erst schliesst es das Fenster, dann beendet es das Werkzeug (etwa das Setzen), dann hebt es die Auswahl auf. Auch ein Klick daneben oder eine andere Auswahl schliesst das Fenster. In einer freigegebenen Revision und mit Leserecht öffnet nichts von selbst; per Rechtsklick lässt sich das Fenster ansehen, die Felder und Schaltflächen sind gesperrt. Dieselben Schaltflächenreihen stehen unter «Eigenschaften» bei den Angaben zum Betriebsmittel.
- **Seitenbereiche einklappen:** Bei geöffneter Seite sind die Bereiche neben dem Blatt zunächst eingeklappt und nehmen nur eine schmale Leiste ein. Links klappt der Reiter «Seiten» den Projektbaum aus, «‹ Einklappen» schliesst ihn wieder. Rechts gibt es die Reiter «Eigenschaften», «Kommentare» und «Prüfungen (n)»; ein Klick zeigt genau diesen Bereich, «Einklappen ›» oder **Esc** im Bereich schliesst ihn. Ein Doppelklick auf ein Element im Werkzeug «Auswählen» und «Alle Eigenschaften ›» im Schnellfenster klappen «Eigenschaften» aus. Neue Prüfhinweise klappen nichts auf, der Reiter zeigt nur die Anzahl. Der Zustand wird in diesem Browser gemerkt. In der schmalen Ansicht (unter 900 px) steht alles untereinander wie bisher.
- **Lange Kenndaten** brechen auf dem Schaltplan um: bei « / » je Teil eine Zeile, sonst nach Wörtern (höchstens 12 Zeichen je Zeile, längere Wörter bleiben ganz). Das gilt auch für bestehende Projekte; neu erzeugte PDF zeigen ihre Kenndaten deshalb umbrochen.
- **Beschriftungen verschieben:** Kennzeichen, Kenndaten (stehen unter dem Kennzeichen, solange das Betriebsmittel Kenndaten hat; Klemmen zeigen sie nicht), die Funktion (der Verwendungszweck, unter den Kenndaten, gemeinsam mit allen ihren Zeilen verschiebbar), Anschlussbezeichnungen, Querverweise (auch der Potenzialname an einer Abbruchstelle), jede Zeile des Kontaktspiegels und der Rückverweis am Kontakt lassen sich im Werkzeug «Auswählen» einzeln mit der Maus ziehen, unabhängig vom Symbol, in Schritten von 0,5 mm. Erst ab 3 Bildschirmpunkten Bewegung wird gezogen; ein Klick auf einen Verweis springt wie bisher zum Ziel, mit Umschalt wirkt der Klick wie auf dem Symbol. In den anderen Werkzeugen fangen nur Verweise mit Sprungziel den Klick ab; auf alle übrigen Texte klickt man wie auf das Blatt. Die Verschiebung gilt je Darstellung und je Text, wandert beim Verschieben des Symbols mit und bleibt beim Drehen in Blattrichtung gleich. Bildschirm und PDF zeigen dasselbe; Kopieren, Einfügen und Makros nehmen sie mit. Texte innerhalb der Symbolzeichnung (etwa im Gerätekasten) bleiben fest, ebenso Leitungs- und Schienenbeschriftungen. «Beschriftungen zurücksetzen» unter «Eigenschaften» stellt alle Texte der gewählten Symbole in einem Schritt an ihre Vorgabelage zurück. Zwei Personen können gleichzeitig verschiedene Texte verschieben, ohne dass etwas verloren geht.
- Eine markierte Gruppe lässt sich als Makro speichern.
- **Gerätekasten** für beliebige Geräte mit frei benannten Anschlüssen.

## Schienen

Eine Schiene ist eine durchgehende waagrechte Sammelleitung eines Potenzials, etwa L1, N, PE, 24 V oder eine Busader.

1. Werkzeug «Schiene» (Taste S) wählen. Links erscheinen die **Schienensätze**: 3L+N, 3L+N+PE, L+N+PE, 3L (nur L1 bis L3), N+PE (getrennt davon), PE (einzeln), 24V/0V, KNX, LoxLink (`LoxLink BU`, `LoxLink WH`), Tree, DALI und eigene.
2. Namen bei Bedarf ändern (etwa `DA+ 2`). Vorhandene Potenziale gleichen Namens werden verwendet, sonst angelegt.
3. Auf der gewünschten Höhe auf das Blatt klicken. Die Schienen entstehen im Abstand von 7,5 mm über fast die ganze Blattbreite, die oberste auf Höhe des Zeigers. Ist «Zeile mittig» eingeschaltet, liegt stattdessen der ganze Satz mittig in der Zeile unter dem Zeiger (Mitte zwischen erster und letzter Schiene, auf 2,5 mm gerundet), schon in der Vorschau; nahe am Rand bleibt er auf der Zeichenfläche. Das Verschieben bestehender Schienen ändert sich dadurch nicht.

- «Als Satz speichern» hält die aktuellen Namen als eigenen Satz im Projekt fest. Wählt man einen eigenen Satz, lässt er sich darunter umbenennen («Satz umbenennen») oder löschen («Satz löschen», im Hinweis am unteren Rand oder mit «Rückgängig» zurückholbar). Platzierte Schienen und ihre Potenziale bleiben. Haben zwei Personen gleichzeitig umbenannt, fragt der Editor dort, welcher Name gilt. Eingebaute Sätze sind unveränderlich.
- Haben zwei Personen gleichzeitig denselben Satz gesetzt, gibt es seine Potenziale doppelt, und zwischen ihnen fehlt die Weiterführung. Die Prüfung meldet «Potenzialname … ist mehrfach vergeben», ein Klick führt zum Namen. Zum Auflösen die Schienen auf ein Potenzial legen (Eigenschaften einer Schiene) und das andere umbenennen, oder den Hinweis mit Begründung übersteuern. Zusammengelegt wird nichts von selbst.
- Projekte mit Potenzialen aus dem früheren LoxLink-Satz (`LoxLink +`, `LoxLink -`) behalten diese unverändert; der Satz legt bei Bedarf `LoxLink BU` und `LoxLink WH` daneben an.
- Auf einer Seite ohne Schienen übernimmt «Schienen der Vorseite übernehmen» die der vorherigen Seite des Schranks. Die Kopien sind eigenständig.
- Verschieben geht nur senkrecht (ziehen oder Pfeiltasten auf und ab), die Enden einer gewählten Schiene zieht man waagrecht. **Abgriffe folgen der Höhe**, ihre waagrechte Lage bleibt dabei. Waagrecht verschiebt man einen Abgriff, indem man das senkrechte Leitungsstück daran zur Seite zieht.
- Löschen oder Verkürzen lässt die Leitungen stehen. Die Prüfung meldet Abgriffe ausserhalb oder an gelöschten Schienen, ausserdem Schienen ohne gültiges Potenzial, ohne Länge oder übereinanderliegende Schienen. Ausser dem fehlenden Potenzial gilt das jeweils nur für die geöffnete Seite. «Rückgängig» stellt alles wieder her.
- **Abgreifen:** Beim Verbinden auf die Schiene klicken. Dort entsteht ein Abgriff, oder die Leitung endet dort.
- **Linienart, Abgriffart und Farbe** (aus der Farbtabelle, siehe unten) gehören zum Potenzial und gelten für alle seine Schienen und Leitungen; man ändert sie in den Eigenschaften einer Schiene. Abgriff «Punkt» oder «durchgeschlauft» (die letzten 2,5 mm laufen schräg, ohne Punkt). Vorgaben der eingebauten Sätze: N gestrichelt, PE strichpunktiert, LoxLink durchgeschlauft. Linienarten sind Darstellung, keine Normaussage.
- **Schiene auf ein neues Potenzial abtrennen:** Zwei Netzteile im Schrank sind zwei Kreise, auch wenn die Schienen gleich heissen. Schiene wählen, in den Eigenschaften bei «Name des neuen Potenzials» einen Namen eintragen (vorgegeben ist der bisherige Name mit der kleinsten freien Zahl ab 2, etwa «24V 2») und «Nur diese Schiene abtrennen» wählen. «Ab hier für alle folgenden Seiten abtrennen» nimmt zusätzlich alle Schienen des bisherigen Potenzials auf den späteren Stromlaufplan-Seiten desselben Schranks mit; diese Seiten werden dazu erst geladen, das kann einen Moment dauern. Das neue Potenzial übernimmt Linienart, Abgriffart und Farbe. Gibt es den Namen schon, erscheint ein Hinweis und nichts geschieht. Die Weiterführung (Pfeile) trennt sich damit von selbst. Das neue Potenzial bleibt bestehen; eine Schiene lässt sich jederzeit über die Auswahl «Potenzial» wieder auf ein anderes legen, einen Befehl zum Zusammenführen gibt es nicht. Leitungen, bei denen von Hand ein eigenes Potenzial gesetzt ist, behalten es. «Rückgängig» nimmt das Abtrennen in einem Schritt zurück.
- **Weiterführung:** Hat die nächste oder vorherige Seite **desselben Schranks** eine Schiene desselben Potenzials, stehen am Ende Pfeil und Verweis. Sie entstehen selbst und stimmen auch nach dem Einschieben, Umsortieren und Löschen von Seiten. Dazwischen dürfen Seiten fehlen. Ein Klick springt, im PDF als Link. Liegen mehrere Schienen eines Potenzials auf einer Seite, trägt nur die äusserste den Pfeil. Über Schrankgrenzen geht es mit Klemme oder Abbruchstelle weiter.
- **Klemmenplan:** Führt eine Klemme auf eine Schiene mit Abgriff «Punkt», ist das Ziel der Potenzialname; bei «durchgeschlauft» sind es die Nachbarn auf der Schiene, am Rand der Verweis zur Nachbarseite.
- **Kopieren und Makros** nehmen Abgriffe mit, Schienen nicht. Beim Einfügen hängt sich ein Abgriff an die Schiene desselben Potenzials, sofern sie an dieser Stelle liegt, sonst wird er ein freier Verbindungspunkt.

## Mehrpolige Leitung

Statt jeden Pol einzeln zu ziehen:

1. «Verbinden» (W), bei Bedarf die Polzahl mit 1 bis 5 wählen. Vorgegeben ist die Polzahl des angeklickten Geräts, wenn es oben und unten gleich viele Anschlüsse (2 bis 5) hat, sonst 1. Überspannungsableiter verbinden alle Pole auf einmal: Vorgegeben sind ihre Leiteranschlüsse (L1, L2, L3, N bzw. L, N), PE unten bleibt einpolig. Einseitig belegte Gerätekästen der Herstellerbibliotheken bleiben bei 1, ausser zwischen ihren Leiteranschlüssen und Schienen: Besteht die angeklickte Seite nur aus verschiedenen Leitern (etwa `L1 L2 L3 PE` am Netzteil) und liegt am anderen Ende ein Stapel aus mindestens zwei Schienen, werden alle diese Leiter in einem Zug verbunden, in beide Richtungen. Ebenso verbindet eine Reihe von Leiterklemmen (Klemmenblock oder Klemmenleiste mit L, L1 bis L3, N, PE oder entsprechender Klemmenart) mit einem Schienenstapel alle Leiter ab der angeklickten Klemme in einem Zug, höchstens so viele wie Schienen. Liegt zwischen Klemme und Schiene ein Kontakt oder Schutzorgan in den Spalten der Pole, laufen die Leitungen über dessen Anschlüsse; PE bleibt direkt. Nummerierte Klemmen (1, 2, 3 …), eine einzelne Schiene und das Verbinden zweier Klemmen bleiben eine Leitung.
2. Den **ersten Pol** anklicken, dann das Ziel des ersten Pols. Das geht zwischen Schienen, Geräten und Klemmen.

- Zugeordnet wird der Reihe nach: Schienen von oben nach unten, Anschlüsse und Klemmen von links nach rechts. N und PE gehen immer an N und PE; ein zweipoliger FI/LS ab L2 verbindet also L2 und N. Gleichnamige Anschlüsse eines Geräts (etwa zweimal «L») erhalten nie zwei verschiedene Phasen; das zweite Paar bleibt rot.
- Die Vorschau zeigt alle Leitungen vor dem Klick. Ein Pol ohne Gegenstück ist rot und wird nicht gezeichnet; Phasen vor dem angeklickten Pol bleiben unverbunden (gestrichelt rot). Unten links auf der Zeichnung steht dazu der Hinweistext.
- Es entstehen einzelne Verbindungen mit eigener Nummer, Farbe und Kabelader. Ein «Rückgängig» nimmt alle zusammen zurück.
- Ecken werden gestaffelt. Bei ungewöhnlichen Lagen (etwa stark gedrehten Zielen) das Ergebnis ansehen und Teilstücke bei Bedarf auseinanderziehen.

### N, PE und Farben

- Beginnt oder endet eine neue Leitung an N oder PE (Schiene, Anschluss oder Klemme), erhält sie dieses Potenzial selbst, auch hinter Geräten. Bringt das Netz schon ein anderes Potenzial mit, wird nichts gesetzt; Widersprüche meldet die Prüfung.
- Welche Farbe eine Leitung zeigt, steht im Abschnitt «Aderfarben».

## Aderfarben

Farbe und Kürzel wählt man einmal am Potenzial; sie gelten für alle Leitungen dahinter.

### Farbtabelle

Unter «Projektdaten», Abschnitt **Farben** (nur im Bereich «Ganzes Projekt»). Je Eintrag: Kürzel (höchstens 20 Zeichen), Farbe, wahlweise eine zweite Farbe («Schwarz setzen» wählt Schwarz, wenn noch keine gesetzt ist; «Keine Farbe» entfernt sie) und die Nutzung als freier Text. **Die Angaben zur Nutzung sind gegen keine Norm geprüft.**

- Neue Projekte beginnen mit einer Vorlage. «Standardtabelle übernehmen» legt fehlende Kürzel der Vorlage an und gibt den Potenzialen L1, L2, L3, N und PE ohne Farbe den passenden Eintrag; Vorhandenes bleibt.
- Neue Einträge legt man unter der Tabelle an, die Pfeile ändern die Reihenfolge. Löschen lässt sich mit «Rückgängig» zurückholen. Potenziale und Leitungen, die auf einen gelöschten Eintrag verweisen, werden schwarz und in den Prüfungen gemeldet; ein Klick führt hin. Der Hinweis zu Leitungen gilt nur für die geöffnete Seite, der zu Potenzialen erscheint immer.
- Haben zwei Personen ein Kürzel gleichzeitig geändert oder doppelt vergeben, führt der Prüfhinweis zur Zeile. Dort wählt man den geltenden Wert, ändert das Kürzel oder übersteuert die doppelte Vergabe mit Begründung.
- «Farbkürzel anzeigen» gilt für das ganze Projekt, Bildschirm und PDF.
- Ändern dürfen nur Bearbeiter und Admin.

### Zuordnen und Vererbung

- Am **Potenzial** (Eigenschaften einer Schiene oder einer Leitung mit gesetztem Potenzial) unter «Farbe», an einer einzelnen **Leitung** unter «Linienfarbe». Die Wahl an der Leitung geht vor; «keine» nimmt sie zurück.
- Frühere frei gewählte Farben wirken weiter und stehen als «eigene Farbe» in der Auswahl. Sobald ein Eintrag gewählt ist, gilt dieser; «keine» entfernt beides. Neue freie Farben lassen sich nicht mehr setzen.
- Die Farbe läuft durch Sicherungen, Schutzschalter, Überlastrelais, Hauptkontakte, Hauptschalter, Klemmen und Steckverbinder je Pol weiter, solange die Leitung dahinter kein eigenes Potenzial hat. Sie endet an Verbrauchern, Wandlern, Spulen, Überspannungsableitern, Steuerkontakten sowie Hersteller- und importierten Symbolen und gilt je Seite. Treffen verschiedene Potenziale zusammen, bleibt die Leitung schwarz.
- Das Kürzel steht einmal je zusammenhängender Leitung. Ist das Feld «Aderfarbe» ausgefüllt, steht dessen Text dort; es färbt nichts.
- Die Vererbung ist nur Darstellung: Netze, Prüfungen, Klemmenplan und Listen ändern sich nicht.
- Weiss erscheint hellgrau. Ohne Farbe ist alles schwarz. Der PDF-Export kann alles schwarzweiss ausgeben; die Kürzel bleiben.

## Zeilen und Verweisformat

- Links vom Rahmen stehen die **Zeilen A, B, …** zur Orientierung; Spalten sind die Pfade oben. Unter «Einstellungen» je Format (0 bis 10, 0 = aus; Vorgabe 6 bei A3 quer, A4 hoch und A4 quer), je Schrank übersteuerbar. Auch bestehende Seiten zeigen sie; freigegebene Revisionen bleiben unverändert. Verweise nennen keine Zeile.
- «Verweisformat» (Einstellungen, je Projekt): `13.1` oder `13/1`, überall gleich (Blatt, Klemmenplan, Listen, PDF). In einen anderen Schrank heisst es bei `/` `+S2 13/1`.
- «Blattformat» (Einstellungen, je Projekt): «A3 quer» oder «A4 quer» gilt für alle Seiten und alle erzeugten Blätter (Deckblatt, Verzeichnisse, Listen, Klemmenplan); bei der Seite steht dann das Format mit dem Zusatz «(Projekt)» statt der Auswahl. «Je Seite wählbar» ist die Vorgabe und stellt die Formate der Seiten wieder her. A4 quer wird auf der Fläche von A3 gezeichnet und rund 71 % gross gedruckt, beim Umstellen verschiebt sich nichts. Eine Seite, die als A4 hoch angelegt wurde, bleibt A4 hoch, bis man sie in ihren Eigenschaften «Auf Projektformat umstellen» lässt. Legenden im Querformat folgen dem Projekt, «A4 hoch» bleibt wählbar.

## Bezeichnungen und Verweise

- Kennzeichen entstehen selbsttätig (Standard `-{page}{letter}{path}`, unter «Einstellungen» oder je Schrank änderbar). Von Hand Gesetztes ist **fixiert** und wird beim Neunummerieren nicht verändert. «Fixierung aufheben» gibt es wieder frei.
- **Spule und Kontakt:** beim Kontakt unter «Betriebsmittel» das Schütz oder Relais wählen. Der Kontaktspiegel erscheint selbst.
- **Verwendungszweck:** freier Text zum Betriebsmittel, direkt unter dem Kennzeichen (bei Klemmen unter «Angaben zum Betriebsmittel»). Er steht in der Auswahl «Betriebsmittel» hinter der Bezeichnung (`-105K3 · Audio ELA`); «Betriebsmittel suchen» findet Bezeichnung und Zweck. Auf dem Schema und im PDF steht er als «Funktion» unter den Kenndaten (ohne Kenndaten direkt unter dem Kennzeichen), bei längerem Text in Wörtern umgebrochen auf höchstens drei Zeilen; ist er länger, endet die dritte Zeile mit «…». Bei Klemmen erscheint er dort nicht. Bearbeiten lässt er sich im Schnellfenster. Dasselbe gilt für Kennzeichen, Kenndaten und freie Texte in den Eigenschaften: Übernahme nach der Tipp-Pause, Esc stellt den alten Wert her, ein Rückgängig-Schritt je Eingabe. Felder in Tabellen übernehmen weiterhin mit Enter oder beim Verlassen.
- **Anschlussnummern der Kontakte:** Wird ein Öffner, Schliesser (auch verzögert) oder Wechsler einem Gerät zugeordnet (auch «Eigenes Betriebsmittel»), erhält er die kleinste freie Ordnungsziffer dieses Geräts über alle Seiten, dahinter die Funktionsziffer: Öffner 1/2, Schliesser 3/4, Wechsler 1/2/4, verzögerter Öffner 5/6, verzögerter Schliesser 7/8. Beispiel: 11/12, 21/22, 33/34, 41/42/44; ab der zehnten Ziffer 103/104. Löschen oder Lösen eines Kontakts ändert die anderen nicht. Von Hand gesetzte Nummern bleiben fixiert und belegen ihre Ziffer. Hauptkontakte bleiben unverändert. Doppelte Nummern an einem Gerät meldet die Prüfung; «Anschlüsse neu nummerieren» beim Gerät zählt die automatischen Nummern in Blattreihenfolge neu, mit Vorschau.
- **Kanäle zuordnen:** Einen Kanal eines Loxone- oder DMX4ALL-Geräts zeigt der «Kanalkontakt» (Grundbibliothek, «Kontakte») im Strompfad der Last, gezeichnet als Schliesser. Den Kontakt setzen, unter «Betriebsmittel» das Gerät wählen, dann unter «Kanal» den Kanal. Die Liste stammt aus den Anschlüssen des Geräts; bereits belegte Kanäle stehen mit ihrem Ort dabei. Kanäle gibt es für Relaisausgänge (Loxone Q1, DMX4ALL «Relais 1» mit den Klemmen 1.1/1.2), Digitaleingänge (I1, IN1), Analogeingänge (AI1), Analogausgänge (AQ1, ANALOG1, OUT1 der 0-10-V-Schnittstellen), Dimmerkanäle (AQ1 der Dimmer Extension, R/G/B/W der RGBW-Dimmer, OUT1, LED1, PWM1 und Farbklemmen der DMX4ALL-LED-Dimmer, Nano-Kanäle) und DMX-Gruppen der DMX4ALL-Splitter, -Merger und -Player (OUT1, DMX1 …). Ebenso bieten WAGO-750-Module und Siemens LOGO! ihre Ein- und Ausgänge an (die LOGO!-Analogmodule nicht). Einen Ausgang mit nur einer Klemme (etwa DO 1 am 750-530) wählt auch ein gewöhnlicher Schliesser: Die Klemme steht oben, unten bleibt es leer. Ist ein WAGO-Modul nur als Frontansicht gezeichnet, lassen sich seine Kanäle trotzdem wählen; der Kontaktspiegel steht dann unter der Front (je Kontakt Klemme und «Seite.Pfad», bei verkleinertem Massstab senkrecht). Liegt auch das Modulsymbol im Plan, steht er dort. Die Wahl setzt die Anschlussbezeichnungen des Kontakts (Q1.1/Q1.2; bei einem einzelnen Anschluss nur oben, etwa I1). Wie bei Spule und Kontakt steht am Kontakt der Verweis auf das Gerät «(Seite.Pfad)», am Gerät links unter dem Kennzeichen je Kanalkontakt eine Zeile «Q1.1/Q1.2  Seite.Pfad»; ein Klick springt. Ohne gewählten Kanal zeigt der Kontakt «?»; «Kein Kanal» in der Liste setzt ihn dorthin zurück. Doppelt vergebene Kanäle meldet die Prüfung, auch gegen einen gewöhnlichen Kontakt desselben Geräts mit den Namen des Kanals (etwa Q1.1/Q1.2 von Hand). Die automatische Nummerierung der Kontakte (13/14 …) lässt Kanalkontakte aus; gewählte Kanäle gelten als von Hand gesetzt. Wählen zwei Personen gleichzeitig verschiedene Kanäle, entsteht ein Konflikt; eine neue Wahl löst ihn. Das Beispielprojekt zeigt Q1 des Miniservers auf der Seite «Steuerung». Kanalzuordnung und Anschlüsse der Herstellergeräte sind ungeprüft.
- **Zeitrelais und Schrittschalter:** In der Grundbibliothek unter «Schütze und Relais» liegen Relais ansprechverzögert, rückfallverzögert, ansprech- und rückfallverzögert sowie der Schrittschalter (Stromstossrelais), unter «Kontakte» die ansprech- und rückfallverzögerten Schliesser und Öffner. Alle verhalten sich wie Spule und Kontakt: Kontaktspiegel, Rückverweis und Anschlussnummern. Beispiel: Öffner, ansprechverzögerter Schliesser, rückfallverzögerter Öffner ergibt 11/12, 27/28, 35/36. Die Darstellung ist ungeprüft.
- **Abbruchstellen:** Symbol setzen, «Ziel suchen», «Ziel anklicken» oder Freitext. Ein Klick auf den blauen Verweis springt zum Ziel.
- **Tabellen:** Werte gesammelt bearbeiten, suchen und ersetzen, CSV ein- und ausgeben.

## Klemmen und Kabel

- Ein Klemmensymbol legt eine Klemme in der zuletzt angelegten Leiste des Schranks an.
- **Zweck der Klemme:** Eine Klemme übernimmt den **Verwendungszweck des Schutzorgans** (LS, FI, FI/LS, Sicherung …), an dem sie über die Leitung hängt, auch über Verbindungspunkte, weitere Klemmen und verknüpfte Abbruchstellen auf anderen Seiten; nicht über Schienen und nicht durch andere Geräte (Schütz, Relais). Ändert sich der Zweck am LS, folgt die Klemme. Hängt sie an mehreren, stehen alle da, mit « / » getrennt. Angezeigt wird er bei einer einzelnen Klemme rechts neben ihr (verschiebbar), im Klemmenplan in der Spalte «Zweck» und im Klemmeneditor; Kästchen eines Klemmenblocks zeigen nur ihren **eigenen** Text (senkrecht über oder unter dem Kästchen); hat der Block keinen eigenen Verwendungszweck, steht der übernommene Zweck seiner Kästchen mittig unter dem Block (verschiedene mit « / » getrennt, im Feld «Verwendungszweck» des Blocks als grauer Platzhalter), ein eigener Text des Blocks übersteuert. Ein eigener Text unter «Zweck der Klemme» (Eigenschaften oder Klemmeneditor) übersteuert; leer oder «Fixierung aufheben» gibt wieder den übernommenen frei. Die Schnellsuche findet Klemmen auch nach ihrem Zweck.
- **Lage des Zwecks an der Klemme:** Unter «Eigenschaften» bestimmt «Zweck steht», wo der Zweck einer einzelnen Klemme (auch einer RJ45-Buchse) steht: **rechts** neben ihr (Vorgabe), **oben** oder **unten**. Oben und unten steht er senkrecht rechts der Leitung, von unten nach oben zu lesen, damit Klemmen in einer Reihe im Abstand von 5 mm ihre Texte nicht überdecken; oben beginnt er über der Zeile der Kennzeichen. Bei einer liegenden Klemme (um 90° gedreht) steht er waagrecht mittig über bzw. unter ihr. Sind mehrere Klemmen gewählt, gilt die Auswahl für alle zusammen («verschieden» zeigt, dass sie sich unterscheiden). Die Lage gilt je Darstellung; eine Verschiebung von Hand entfällt beim Wechsel, danach lässt sich der Text wieder ziehen. Kopieren, Einfügen und Makros nehmen die Lage mit.
- **Zweck je Kästchen im Klemmenblock:** Ist der Block gewählt, hat unter «Eigenschaften» jedes Kästchen ein Feld «Zweck der Klemme» (etwa «Ab UV 1.1 1F13» an der Einspeiseklemme, «Auf», «Ab», «Licht» an I/O-Klemmen). Der Text steht senkrecht **oben** (Vorgabe) oder **unten** am Kästchen; «Zweck steht» gilt für den ganzen Block, ein eingefügtes Kästchen übernimmt die Lage. Steht Text unten, rückt der Verwendungszweck des Blocks darunter. Der Verwendungszweck des ganzen Blocks hat eine eigene Auswahl «Verwendungszweck steht»: **unten** (Vorgabe) oder **oben**, dann über den Kästchen und deren Texten.
- **RJ45-Buchse:** Jede Buchse ist ein eigenes Betriebsmittel und erhält beim Setzen ihr Kennzeichen nach Seite und Pfad wie ein Gerät (`-2X3`, die zweite im selben Pfad `-2X3.1`); am Symbol und als Ziel einer Leitung steht nur das Kennzeichen, ohne Doppelpunkt und Klemmennummer. Im Klemmenplan steht sie als Leiste mit einer Klemme. Gewöhnliche Klemmen kommen nie in die Leiste einer Buchse. Buchsen aus der Zeit davor behalten ihre Leiste; «Neue Leiste» unter «Eigenschaften» gibt einer Buchse ihr eigenes Kennzeichen mit der Seitenzahl.
- **Klemmenblock:** «+ Klemmenblock» oben in der Auswahl. Die Namen der Klemmen mit Leerzeichen eintippen (`L N 1 2 DA+ DA- PE`, höchstens 50, je höchstens 12 Zeichen, keine doppelten), Verwendungszweck eintragen, Vorlage `LNPE`, `3LPE` oder `3LNPE` zum Ausfüllen wählen, «Extern oben» für eine Einspeisung ankreuzen, «Setzen». Ein Block ist eine **eigene Klemmenleiste** mit eigenem Kennzeichen: Die Kästchen stehen aneinander, der Name steht im Kästchen, das Kennzeichen links vom ersten, der Verwendungszweck mittig darunter (beides verschiebbar). Jedes Kästchen ist eine echte Klemme; ihr Name ist die Klemmennummer und bleibt bei «Klemmen neu nummerieren» stehen. `N` und `PE` erhalten die Klemmenart; **Potenziale setzt der Block keine**, die Farbe kommt von der Leitung. Anschluss 1 (intern) liegt oben, Anschluss 2 (extern) unten, mit «Extern oben» umgekehrt.
- **Klemmenblock bearbeiten:** Ein Klick wählt den ganzen Block; Verschieben, Kopieren und Löschen wirken auf alle Kästchen. **R** wendet den Block (intern oben oder unten), Spiegeln gibt es nicht. Eine Kopie ist eine neue Leiste mit neuem Kennzeichen und denselben Namen. Löschen entfernt auch die Leiste samt Klemmen, wenn sonst nichts von ihr gezeichnet ist; «Rückgängig» holt alles zurück. Eigene Vorlagen: Block wählen und als Makro speichern. Ist der ganze Block gewählt, stehen in den Eigenschaften «Klemmen des Blocks»: Kennzeichen und Verwendungszweck der Leiste, je Klemme der Name (Enter übernimmt, Doppelte und zu lange Namen werden abgewiesen) sowie **←**, **→** (mit dem Nachbarn tauschen), **+** (danach einfügen, die Nummer ist ein Vorschlag zum Umbenennen), **×** (entfernen) und «Vorn einfügen». Was dahinter steht, rückt mit; Leitungen bleiben an ihrer Klemme. Beim Entfernen gehen das Kästchen samt seinen Leitungen und die Klemme mit; der Hinweis am Rand holt sie zurück. Das letzte Kästchen lässt sich nur mit dem ganzen Block löschen. Das gilt für Blöcke in einer waagrechten Reihe; von Hand senkrecht gestapelte Blöcke ändert man im Klemmeneditor. Alte Blöcke aus einzelnen Klemmen bleiben unverändert.
- **Anschluss 2 (unten) ist extern, Anschluss 1 intern.**
- «Klemmen»: Reihenfolge, Nummern, PE/N, Stockwerke, Brücken, Reserve, Klemmenplan als PDF.
- «Kabel»: Kabel und Adern verwalten. Belegt wird eine Ader in den Eigenschaften der Verbindung.

## Front

Eine Front-Seite zeigt die Türe oder den Gehäusedeckel eines Schranks mit seinen Befehls- und Meldegeräten im 22-mm-Standard (Bohrung 22,5 mm). Die Geräte darauf sind **dieselben Betriebsmittel** wie im Stromlaufplan: Kennzeichen und Beschriftung kommen von dort, Umbenennen wirkt überall. Tragschienen und die Disposition (Innenaufbau) gibt es noch nicht.

### Seite anlegen und Massstab

- Im Projektbaum beim Schrank **«+ Front»** (neben «+ Seite»). Die Seite heisst «Front» und hat den Massstab 1:5. Ein Schrank darf mehrere Fronten haben.
- In den Eigenschaften der Seite wählt **«Massstab»** 1:1, 1:2, 1:5 oder 1:10 (nur bei Front-Seiten; gesperrt für Leser und in freigegebenen Schränken). Masse in der Zeichnung sind immer echte Millimeter; das Blatt wird entsprechend grösser (bei 1:5 ist ein A3-Blatt 2100 × 1485 mm gross).
- Im Schriftfeld steht als Dokumentart **«Front (1:5)»**. Bei A4 kommt die Verkleinerung des Drucks dazu und das Schriftfeld nennt den Gesamtmassstab, etwa «Front (1:7,1)» bei A4 und 1:5 oder «Front (1:14,1)» bei A4 und 1:10. Eine eigene Zelle für den Massstab im Schriftfeld gibt es nicht.
- Rahmen, Pfadnummern und Zeilen erscheinen wie auf einem Stromlaufplan, im Massstab der Seite vergrössert; auf dem Papier sind sie gleich gross wie dort.
- Beschriftungen (Kennzeichen, Beschriftungsschild), freie Texte und Linienbreiten behalten ihre Grösse **auf dem Papier** (2,5 mm Schrift); die Geräte selbst sind massstäblich.
- Die Rasterpunkte zeigen das gewählte Raster der Front (siehe «Raster und Fluchten»). Auch bei 1:10 lässt sich so weit wegzoomen, dass das ganze Blatt zu sehen ist.

### Werkzeuge

Auf einer Front gibt es «Auswählen», **«Gehäuse»**, **«Ausschnitt»** und «Text». Verbinden und Schienen fehlen (W und S wirken nicht), ebenso die Schalter «Zeile mittig» und «Spalte mittig».

- **Gehäuse:** Von Ecke zu Ecke aufziehen. Ein neues Gehäuse ist eine «Türe»; unter «Eigenschaften» lässt sich die Art auf «Montageplatte» oder «Gehäuse» stellen. Eine Türe zeigt zusätzlich eine gestrichelte Linie 10 mm innerhalb des Rands. Gewählt wird ein Gehäuse am **Rand**, damit Geräte darauf anklickbar bleiben.
- **Ausschnitt:** Nur ein Klick setzt eine runde Bohrung 22,5 mm. Ziehen zieht einen **eckigen** Ausschnitt **von der Mitte aus** auf (ein Zug nur waagrecht oder nur senkrecht legt nichts an). Unter «Eigenschaften»: Form «rund» oder «eckig», Breite und Höhe in mm (rund: Durchmesser). Freie Ausschnitte stehen für Kabeleinführungen, Displays oder Lüftungsgitter ohne Gerät.
- Masse und Lage liegen im Raster von 2,5 mm und sind grösser als 0; ein Wert wie 601 mm wird mit Hinweis abgewiesen. Die Lage eines Gehäuses ist seine linke obere Ecke, die eines Ausschnitts seine Mitte.
- Verschieben (Ziehen, Pfeiltasten), Entf, Strg+A und «Rückgängig» wirken wie bei anderen Elementen.

### Raster und Fluchten

- **«Raster»** in der Werkzeugleiste: 2,5, 5, 10 (Vorgabe), 25 oder 50 mm, je Browser gemerkt. Darauf rasten Geräte, Ausschnitte, Gehäuse und Texte beim Setzen, Aufziehen und Ziehen; beim Gehäuse liegen die Ecken im Raster. Die Pfeiltasten verschieben um eine Rasterweite. Was schon liegt, bleibt, wo es ist. Masse, die in den Eigenschaften getippt werden, dürfen weiterhin jedes Vielfache von 2,5 mm sein; Einfügen aus der Zwischenablage rastet auf 2,5 mm.
- **Fluchten:** Liegt beim Setzen oder Ziehen ein Gerät, ein Ausschnitt oder die Mitte eines Gehäuses auf fast gleicher Höhe oder in fast gleicher Spalte, rastet die Mitte dorthin und eine gestrichelte Hilfslinie zeigt es. Das hat Vorrang vor dem Raster. Der Fangbereich ist 6 Bildpunkte; näher heran zoomen macht ihn feiner. Ecken und Ränder von Gehäusen fangen nicht.

### Geräte auf die Front

- Links in der Auswahl steht zuoberst die Gruppe **«Gerät aus dem Schrank»**: alle Betriebsmittel des Schranks, die noch nicht auf dieser Front stehen (ohne Klemmenleisten). Daneben schlägt eine Auswahl die passende **Ansicht** vor, nach dem Symbol im Stromlaufplan: ein Leuchttaster wird «Leuchttaster», ein Not-Halt «Not-Halt», ein Drucktaster «Drucktaster flach» oder «erhaben». Ohne Vorschlag steht «kein Vorschlag»; jede andere Ansicht der Bibliothek «Front 22 mm» ist wählbar. Gerät anklicken, dann auf das Blatt klicken. Danach verschwindet es aus der Liste. **Nur so** kommt ein bestehendes Betriebsmittel auf die Front.
- **Jedes Symbol aus der übrigen Auswahl legt ein neues Betriebsmittel an**, auch eines aus «Front 22 mm». So entsteht ein Gerät, das keinen Stromlaufplan hat (etwa ein Summer). Einem bestehenden Betriebsmittel zuordnen lässt sich die Ansicht danach unter «Eigenschaften», «Betriebsmittel».
- «Gerät aus dem Schrank» bietet nur Ansichten der Bibliothek «Front 22 mm» an. Ansichten anderer Bibliotheken (eigene, WAGO-Fronten) für ein bestehendes Gerät: aus der übrigen Auswahl setzen und wie eben beschrieben zuordnen.
- Die übrige Auswahl zeigt auf einer Front nur Ansichtssymbole: «Front 22 mm» zuerst und vorgewählt, dann die übrigen Ansichten (etwa die WAGO-Fronten). Gerätekästen, Klemmenblöcke und Makros fehlen hier.
- **Bibliothek «Front 22 mm»:** Drucktaster flach, Drucktaster erhaben, Leuchttaster, Leuchtschalter rastend, Wahlschalter 2 und 3 Stellungen, Schlüsselschalter, Drehtaster, Not-Halt, Meldeleuchte, Summer. Jede Ansicht zeigt die Bohrung 22,5 mm; die Betätigungen sind **selbst gezeichnet, die Masse geschätzt** und alle Symbole ungeprüft. Not-Halt-Pilz und Stellungsmarken ragen über die Bohrung hinaus. Der Leuchtschalter unterscheidet sich vom Leuchttaster nur durch einen kleinen Bogen unten (bei 1:5 knapp erkennbar). Die Farbe von Knopf und Leuchtmelder wird nicht gezeichnet.
- Über jedem Gerät steht das **Kennzeichen**, darunter das **Beschriftungsschild**: der Text aus dem Feld «Beschriftung» des Betriebsmittels (Eigenschaften, Angaben zum Betriebsmittel). Das Schild lässt sich nicht von Hand verschieben. Ist das Betriebsmittel gelöscht, steht nichts. Das gilt für jede Ansicht auf einer Front, auch für WAGO-Fronten und eigene Ansichten; die Schrift ist auf dem Papier 2,5 mm hoch. Auf einem Stromlaufplan zeigen WAGO-Fronten und eigene Ansichten die gewohnte Beschriftung eines Symbols.
- **Ein Betriebsmittel steht höchstens einmal auf einer Front.** Ein zweites Mal wird abgewiesen («Das Betriebsmittel steht schon auf dieser Seite.»), auch beim Zuordnen; die Auswahl «Betriebsmittel» bietet auf einer Front nichts an, was schon dort steht. Auf mehreren Fronten darf dasselbe Gerät stehen.
- Ein Gerät, das nur auf der Front steht (etwa ein Summer ohne Plan), ist kein Fehler. Es erhält sein Kennzeichen nach Seite und Pfad der Front.

### Kopieren und Einfügen

- Strg+V auf einer Front nimmt aus der Zwischenablage nur Ansichten und freie Texte, je Betriebsmittel eine Ansicht. Eine eingefügte Ansicht wird ein **neues** Betriebsmittel. Enthält die Zwischenablage nichts davon (etwa einen kopierten Stromlaufplan ohne freie Texte), erscheint der Hinweis «Auf einer Front stehen nur Ansichtssymbole.» und nichts geschieht.
- **Gehäuse und Ausschnitte werden nicht kopiert.**

### Auswertung und PDF

- Steht ein Gerät auch im Stromlaufplan, ist die Front **nie seine Hauptdarstellung**: Verweise, Kontaktspiegel, Schnellsuche und Neunummerierung richten sich dann nach dem Plan. Steht es nur auf der Front (etwa ein Summer), gilt die Front. Auf der Front stehen keine Querverweise.
- Stückliste und Auswertungen zählen Betriebsmittel, nicht Darstellungen: Ein Gerät auf Plan und Front zählt einmal.
- Das **Symbolverzeichnis** führt die Ansichten von Front-Seiten nicht auf.
- Unten links im Zeichenfeld, über dem Schriftfeld, steht auf jeder Front die **Zahl der Ausschnitte**, etwa «Ausschnitte: 3» (Bildschirm und PDF, 2,5 mm auf dem Papier). Gezählt werden die Ansichten der Bibliothek «Front 22 mm» (je eine Bohrung 22,5 mm) und die freien Ausschnitte; WAGO-Fronten und eigene Ansichten zählen nicht. Die Zahl wird berechnet, nicht gespeichert. Ohne Ausschnitt fehlt die Zeile.
- Im PDF bilden die Fronten einen eigenen Teil **«Fronten»** nach den Stromlaufplänen; im Drucken-Dialog standardmässig an und abwählbar. Das Inhaltsverzeichnis nennt als Art «Front». Massstabsgetreu drucken mit «Tatsächliche Grösse»; das Kontrollmass misst auch auf einem Front-Blatt 100 mm.
- Im Vergleich der Versionsstände erscheinen Gehäuse und Ausschnitte als Objekte («Türe», «Ausschnitt rund»), eine grafische Gegenüberstellung der Front-Seiten gibt es nicht.

### Ältere Programmstände

Ein Programmstand vor dieser Funktion zeigt eine Front-Seite nicht im Baum und meldet sie in den Prüfungen als «Seite mit ungültigen Daten». Die Daten bleiben erhalten. Er kann für eine neue Seite desselben Schranks die Nummer der Front erneut vorschlagen. Alle Beteiligten sollten darum neu laden.

## Dokumentation und Drucken

- «Projektdaten»: Angaben für Deckblatt und Schriftfeld, Logo, Revisionen, Farbtabelle, Schriftfeldvorlage.
- Der Standort eines Schranks steht in der Schriftfeldvorlage als `{building}`, `{section}` und `{room}` zur Verfügung. Das Deckblatt des Schranks führt ausgefüllte Angaben auf.
- **Symbolverzeichnis:** Beim Drucken je Schrank ein Blatt «Symbolverzeichnis» (Nummer Y1, Y2 …) nach den Revisionen, vor den Stromlaufplänen: jedes in diesem Schrank gezeichnete Symbol einmal als Zeichnung mit Name, Kennbuchstabe und Gruppe, sortiert nach Gruppe und Name. Grosse Symbole sind verkleinert, die Zeichnung ist nicht masshaltig; bei Gerätekästen und Herstellersymbolen stehen keine Anschlussnamen. Ohne Symbole entfällt das Blatt; im Drucken-Dialog lässt es sich abwählen.
- «Legenden»: Schrank und Legende wählen, Angaben direkt in der Tabelle ergänzen, Spalten anpassen, als PDF oder CSV ausgeben.
- «Listen»: Stückliste und Kabelliste.
- Das Blatt **Farben** führt in der Dokumentation jedes Schranks alle Einträge der Farbtabelle mit Kürzel, Farbmuster und Nutzung (Blätter F1, F2, …, nach der Stückliste). Bei leerer Tabelle entfällt es; schwarzweiss steht anstelle des Musters das Kürzel.
- Front-Seiten bilden den Teil «Fronten» nach den Stromlaufplänen (siehe «Front»).
- «Drucken / PDF»: Schränke und Bestandteile wählen. Massstabsgetreu mit «Tatsächliche Grösse» (100 %) drucken. A4-Seiten werden auf A3-grosser Fläche gezeichnet und im PDF auf rund 71 % verkleinert gedruckt; das Kontrollmass von 100 mm bleibt dabei massstabsgetreu und misst auf dem Papier 100 mm.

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

### Link für Vor-Ort-Ansicht

Bearbeiter und Admin können je Schrank einen Link ausstellen (Prüfung, beim Schrank «Link für Vor-Ort-Ansicht», «Ausstellen»). Wer den Link oder den QR-Code kennt, sieht ohne Anmeldung das PDF der neuesten freigegebenen Revision dieses Schranks, sonst nichts. Vor einer Freigabe oder bei einem widerrufenen Link erscheint eine neutrale Fehlerseite.

- **Link vor der Freigabe ausstellen**, sonst fehlt der QR-Code auf dem Deckblatt des freigegebenen PDFs. Das Deckblatt trägt den Code nur, wenn beim Freigeben ein Link bestand.
- «Kopieren» legt die Adresse in die Zwischenablage; geht das nicht, ist sie markiert und lässt sich von Hand kopieren. Unter dem QR-Code steht, wann der Link zuletzt abgerufen wurde.
- «Neu ausstellen» und «Widerrufen» fragen vorher nach: **Bereits gedruckte Codes werden ungültig.**
- Leser und Prüfer sehen den Bereich nicht.

**Eigene Adresse für den QR-Code:** Wer Voltaro nicht ins Internet stellen will, legt das PDF selbst auf einem anderen Server ab und trägt dessen Adresse ein (Projektdaten, Bereich: der Schrank, «Adresse für den QR-Code»). Erlaubt sind vollständige Adressen mit `http://` oder `https://`, höchstens 500 Zeichen, ohne Benutzername und Passwort. Ist eine Adresse eingetragen, führt der QR-Code auf dem Deckblatt immer dorthin, auch ohne Link für Vor-Ort-Ansicht und auch im Export für Leser und Prüfer. Sie gilt für PDF, die danach entstehen; bereits freigegebene PDF bleiben unverändert. Am besten eine feste Adresse wählen und bei jeder neuen Revision die Datei dort ersetzen, dann bleibt der gedruckte Code gültig.

**Versionsstände** sichern jederzeit das ganze Projekt. «Vergleichen» zeigt Unterschiede je Objekt und je Seite, «Wiederherstellen» schreibt den alten Stand als neue Änderung und sichert vorher den jetzigen. «In Revisionsliste übernehmen» (Bearbeiter, Admin) trägt einen Stand als Zeile in die Revisionstabelle der Projektdaten ein (Revision für ihren Schrank, Versionsstand für das ganze Projekt); die Zeile lässt sich dort bearbeiten oder löschen und danach erneut übernehmen. Freigaben tragen sich selbst ein.

## Bibliotheken

- **Symbolauswahl:** Gruppen lassen sich auf- und zuklappen; der Browser merkt sich den Zustand. Die Suche umfasst alle eingebauten Bibliotheken, die gewählte zuerst. Serverbibliotheken (etwa QElectroTech) werden nur durchsucht, wenn sie gewählt sind. Eingabe nimmt den ersten Treffer, ausser bei gewählter Serverbibliothek.
- **Ausführungen:** Leitungsschutzschalter, FI, FI/LS, Sicherung und Überspannungsableiter haben je einen Eintrag mit Knöpfen (`1P`, `3P+NT` …; NT = Neutralleitertrenner). Ein Klick auf das Bauteil nimmt die zuletzt gewählte Ausführung (je Browser). «Meldekontakt» gilt für alle Überspannungsableiter. Die Suche zeigt die Symbole einzeln.
- **Sicherungsgruppe (`3×1P`):** drei einpolige LS ohne Schaltverbindung, ein Betriebsmittel mit einem Kennzeichen und einer Charakteristik. Der Neutralleitertrenner wird von Hand geschaltet und ist darum nicht mit den Polen verbunden.
- **Kacheln oder Liste:** umschaltbar, je Browser gemerkt. Kürzt eine Kachel den Namen, erscheint er beim Überfahren vollständig; auf Touchgeräten zeigt ihn die Liste.
- **Zuletzt verwendet:** die sechs zuletzt gesetzten Symbole, je Browser. Symbole aus Serverbibliotheken erscheinen hier in der Fassung, die das Projekt bereits verwendet.
- Eingebaut: Grundbibliothek, KNX, Loxone, DMX4ALL, Waveshare, Siemens LOGO!, WAGO 750, Netzteile und Zähler, Front 22 mm (nur Ansichten für Front-Seiten, siehe «Front»). **Alle Darstellungen sind fachlich ungeprüft.**
- **Loxone:** Anschlüsse aus den Datenblättern abgelesen, **nicht gegengeprüft**. Beim ausgewählten Symbol steht unter «Quelle» die Artikelnummer des Datenblatts und wie sicher die Angaben sind. «Nach Aderfarbe oder Foto» heisst: Im Datenblatt stehen keine Klemmennamen. Vor dem Verdrahten mit dem Datenblatt vergleichen. `.1`/`.2` und `+`/`-` unterscheiden zwei Klemmen eines Paars. Funk- und Steckergeräte haben keine Anschlüsse. Gezeichnet sind die Geräte nach dem Loxone-Muster: gestrichelter Rahmen, Kennzeichen und Name links oben, rechts ein Pfeilschild mit der Funktion (Miniserver, Relay, KNX, Tree …), farbige Balken über zusammengehörigen Klemmen (grün Versorgung, Tree und Digitaleingänge, blau Link, rot Relais, grau Analog und LAN, schwarz Busse) mit Gruppennamen und ein Schliesser-Zeichen zwischen den beiden Klemmen jedes Relaisausgangs. Auch die Lage der Anschlüsse folgt dem Muster (Namen unverändert). Bereits gesetzte Loxone-Symbole behalten Aussehen und Anschlusslage; neu gesetzte (Version 3) zeichnen nach dem Muster. Wird ein Gerät auf Version 3 umgestellt, sind die Leitungen an verschobenen Anschlüssen neu zu ziehen. Seit Version 5 sind alle Loxone-Kästen gleich hoch (40 mm), damit nebeneinander gesetzte Geräte oben und unten bündig stehen; bei Geräten ohne Relaisausgänge liegen die Anschlüsse dadurch oben 2,5 mm höher und unten 5 mm tiefer.
- **Netzteile und Zähler:** ein Symbol je Typ (Weidmüller PRO MAX, MAX3, TOP1 bis TOP3, Pulse, Eastron SDM630, Shelly Pro 3EM), Anschlüsse **nicht gegengeprüft**. Beim SDM630 stehen die Klemmennummern 1 bis 8; welcher Aussenleiter wo liegt, hängt vom Netz ab. `P1` und `P2` an den Impulsausgängen sind eigene Namen.
- **DMX4ALL:** ein Symbol je Produkt, Anschlüsse **nicht gegengeprüft**. Liegen DMX IN und DMX OUT an denselben Klemmen, stehen sie einmal. Relaisklemmen (`1.1`, `1.2`, beim Wechsler `1.3`) und die Vorsätze `IN`, `THRU`, `OUT1` bei Splittern sind eigene Namen; die Quelle am Symbol vermerkt es. Für den PixxSplitter DR8 fehlt das Handbuch, er hat keine Anschlüsse.
- **Waveshare:** drei Modbus-POE-Relaisbaugruppen, Anschlüsse aus Herstellerbildern, **nicht gegengeprüft**. `CH1.1` bis `CH1.3` zählen die drei Klemmen eines Kanals von links nach rechts und sagen nichts über Öffner, Schliesser und gemeinsamen Anschluss: vor dem Verdrahten am Gerät prüfen.
- **Siemens LOGO!:** Basismodule, Digital- und Analogmodule sowie TDE, ein Symbol je Typ für 0BA8 bis 0BA2, Anschlüsse **nicht gegengeprüft**. `Q1.1` und `Q1.2` sind die Klemmen 1 und 2 des Relais Q1. Bei 24CE und 24RCE ist das Klemmenbild nur für 0BA0 belegt (siehe Quelle am Symbol).
- **WAGO 750:** PFC, KNX, Digital- und Analogmodule sowie Endmodule, ein Symbol je Grundnummer, Anschlüsse **nicht gegengeprüft**. Die Variante (etwa `/025-000`) gehört in das Feld «Typ». Anschlüsse heissen nach Klemmennummer und Bezeichnung (`1 DI 1`); im Schema steht die Klemmennummer an der Kante und die Bezeichnung dahinter, für die Erdklemme das Schutzleiterzeichen. Jeder Stecker der PFC ist ein Anschluss (`X3 RS232/RS485`, `X4 CAN`, `X5 DP`), wie die Netzwerkbuchsen (`X1 ETH`). Klemmen ohne Bezeichnung und die seitlichen Leistungskontakte fehlen.
- **WAGO-Baugruppe zeichnen:** In den Kategorien «Front …» liegt zu jedem Modul die Front (100 mm hoch). Bei den Controllern (PFC) trennt eine senkrechte Linie den zurückliegenden Streifen mit SUB-D-Steckern und Netzwerkbuchsen von der übrigen Front, wie im Handbuch (Ansicht). Controller und Koppler tragen zudem das WAGO-Logo in Grün. Die PFC-Fronten zeigen Anzeigen, Kartenschacht, Schalter und Klemmenfarben nach dem Handbuch des jeweiligen Typs (750-8302 ungeprüft). Module nebeneinander setzen, sie stossen im Raster bündig aneinander; wiederkehrende Baugruppen als Makro sichern. Danach unter «Betriebsmittel» jede Front dem Modul im Schema zuordnen, sonst zählt sie in der Stückliste als eigenes Gerät. Die Front bleibt immer Nebendarstellung. Breiten sind auf 2,5 mm gerundet, also **nicht masshaltig**; bei PFC der 2. Generation und PFC300 ist die Breite angenommen (siehe Quelle).
- **Grundbibliothek:** Switches mit 5 und 8 Ports (ein Anschluss je Netzwerkkabel) und Überspannungsableiter 1P, 1P+N, 3P und 3P+N, je mit oder ohne Meldekontakt 11/12/14. Die Meldeanschlüsse liegen rechts, damit mehrpoliges Verbinden sie nicht mit Phasen belegt.
- **KNX:** nur die Spannungsversorgung, Anschlüsse Platzhalter.
- QElectroTech-Symbole erscheinen als eigene Bibliothek, wenn die Administration sie geladen hat.
- **QElectroTech-Texte:** Um 90 oder 270 Grad gedrehte feste Texte stehen senkrecht und lesen sich von unten nach oben, andere Drehungen bleiben waagrecht (Hinweis im Importbericht). Schriftgrössen gelten von 0,5 bis 20 mm. Läge das Kennzeichen innerhalb der Zeichnung, steht es links daneben.
- **QElectroTech-Flächen:** Pläne sind einfarbig. Dunkle Flächen, auf denen weitere Formen oder Texte liegen (etwa Gerätekörper), werden nicht ausgefüllt (Hinweis im Importbericht); kleine Flächen wie Punkte bleiben gefüllt.
- **Neuer Import, bestehende Pläne:** Neue Darstellungen gibt es erst, wenn die Administration die Sammlung neu geladen hat (`import-qet`, siehe README). Bereits platzierte Symbole, kopierte Ausschnitte und Makros behalten die alte. Ersetzen: das Symbol neu aus der Bibliothek platzieren, bei Symbolen mit Kennzeichen (ausser Klemmen) in dessen Eigenschaften unter «Betriebsmittel» das bisherige wählen und **erst danach** das alte Symbol löschen. Mit ihm verschwinden seine Leitungen; sie sind neu zu ziehen. Angaben an der alten Darstellung (Anschlussbezeichnungen, Verweise, verschobene Beschriftungen) werden nicht übernommen. **Klemmen deckt dieser Weg nicht ab.**
- Eigene Bibliotheken: Symbole zeichnen oder aus SVG übernehmen, als Datei weitergeben. Die Suche in Serverbibliotheken braucht eine Verbindung.

## Projektdatei

«Projektdatei exportieren» sichert das Projekt samt verwendeten Symbolen. **Nicht** enthalten sind Mitglieder, Kommentare, Versionsstände und Revisionen.
