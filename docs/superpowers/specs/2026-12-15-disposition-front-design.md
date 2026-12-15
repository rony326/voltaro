# Disposition und Front eines Schranks

Wunsch des Auftraggebers vom 15.12.2026. Entwurf, noch nicht freigegeben. Vor der Umsetzung gehört er in `PLAN.md` (Abschnitt 7, 9 und 12) und in Abschnitt 13 (offene Fragen).

## Absicht

Von einem Schrank oder Verteiler sollen zwei weitere Zeichnungen entstehen:

- **Disposition:** Innenaufbau mit Montageplatte, Tragschienen (Hutschienen) und der Bestückung, z. B. ein Elektroverteiler mit mehreren Reihen.
- **Front:** Türe oder Gehäusedeckel mit Befehls- und Meldegeräten im 22-mm-Industriestandard (Bohrung 22,5 mm), z. B. eine Box mit Tastern, Schaltern und Leuchttastern.

Die Geräte darin sind **dieselben Betriebsmittel** wie im Stromlaufplan: Das Kennzeichen kommt von dort, Umbenennen wirkt überall. Die Zeichnungen sind aber auch frei zeichenbar. Betriebsmittel ohne Platz im Schrank (Feldgeräte, Motoren) sind kein Fehler. Beide Seitenarten kommen ins PDF und lassen sich dort abschalten.

Auslöser war ein Beispielbild des Auftraggebers: WAGO-750-Front mit Kennzeichen über und Artikelnummer unter jedem Modul. Diese Darstellung gibt es schon als Symbolfunktion `view`; sie liegt heute auf einer Stromlaufplan-Seite.

## Ziele

- Disposition und Front als eigene Seiten je Schrank, mit denselben Werkzeugen wie die übrigen Seiten (Raster, Undo, Präsenz, Rechte, PDF).
- Geräte kommen aus der Geräteliste des Schranks; neue Geräte dürfen auch hier entstehen (z. B. Gehäuselüfter) und sind dann ohne Plan gültig.
- Reihengeräte rasten auf der Tragschiene in Teilungseinheiten (1 TE = 17,5 mm) ein; die Breite je Tragschiene wird gezählt.
- Das Aussehen eines Geräts richtet sich nach dem **Artikel** (Entscheid des Auftraggebers): je Artikel eine Frontansicht mit echten Massen, nach Datenblatt.
- 22,5-mm-Geräte sitzen in Bohrungen im Raster, mit Kennzeichen und Beschriftungsschild.
- Prüfung «im Plan, nicht eingebaut».
- PDF: Disposition und Front sind eigene Teile der Dokumentation, ein- und ausschaltbar.

## Nicht Ziele

- Keine 3D-Ansicht, keine Kollisionsprüfung mit Normabständen, keine Wärmeberechnung, keine Kabelkanäle oder Verdrahtungswege.
- Keine CAD-Ausgabe (DXF, STEP) für die Fertigung der Bohrungen.
- Keine Herstellerlogos; keine Datenblätter im Repo.
- Kein Ersatz für den Stromlaufplan: Aus der Disposition entsteht kein Plan und keine Verbindung.
- Tragschienenarten ausser der Hutschiene 35 mm (Profil, Lochschiene, Phasenschienen-Systeme) sind nicht enthalten.

## Wege (Auftraggeber hat A gewählt)

| Weg | Folge |
|---|---|
| **A. Zwei neue Seitenarten `layout` und `front`, Geräte als Darstellungen (gewählt)** | Szene, PDF, Seitenauszüge, Rechte und Undo sind da. Schemaänderung, Seitenauszug-Version. |
| B. Eigenes Aufbaudokument je Schrank | Neuer Dokumenttyp mit Server, Rechten und Offline-Speicher; deutlich mehr Aufwand ohne Gewinn. |
| C. Nur Ansichtssymbole auf Plan-Seiten | Kein Einrasten, keine TE-Zählung, PDF nicht nach Art filterbar. |

Aussehen der Reihengeräte: **je Artikel (gewählt)**; verworfen wurde ein allgemeines Symbol je Geräteart mit einstellbarer Breite.

## Entwurf

### Seitenarten

`PAGE_TYPES` erhält `layout` (Disposition) und `front` (Front). Beide dürfen mehrfach je Schrank vorkommen (mehrere Türen, mehrere Montageplatten). Format und Massstab: siehe «Offen». Im Schriftfeld steht als Dokumentart «Disposition» bzw. «Front» (Texte zentral in `packages/shared`).

### Neue Objektarten (`entities.ts`, Dokument `page`)

Namen mit fester Zuordnung (Vorschlag): Montageplatte/Gehäuse/Türe = `panel`, Tragschiene = `mountingRail`, Ausschnitt = `cutout`. «Schiene» im Code bleibt die Potenzialschiene (`rail`); in der Oberfläche heisst die neue Art «Tragschiene».

| Art | Felder | Bemerkung |
|---|---|---|
| `panels` | `pos`, `w`, `h` (ganze Zahlen, 1/100 mm), `kind` (`plate`, `door`, `enclosure`) | Hintergrund der Seite, hat keine Geräte als Kinder; Besitzer: die Seite |
| `mountingRails` | `y`, `x1`, `x2`, `profile` (zunächst nur `35x7.5`) | Hutschiene waagrecht, wie `rails` mit `x1 < x2` im Raster |
| `cutouts` | `pos`, `shape` (`round`, `rect`), `w`, `h` | freie Öffnung ohne Gerät: Kabeleinführung, Display, Lüftungsgitter |

Besitzer ist immer die Seite. Geräte bleiben `placements`; **Koordinaten ganze Zahlen in 1/100 mm**, 1 TE = 1750, 22,5 mm = 2250, beides auf dem Raster von 250.

### Geräte auf einer Tragschiene

- `placements` erhält optional `mountingRailId` (Zeiger auf die Tragschiene). Die Höhe gehört der Tragschiene, `pos` liefert nur x. Das ist dieselbe Regel wie bei `junctions.railId`; `readPage` setzt sie ein. Gelöschte Tragschienen lassen die Geräte stehen (weiches Löschen, Unaufgelöstes wird angezeigt).
- Einrasten: x springt auf ganze TE ab dem linken Schienenende. Befehle in einer eigenen Datei in `shared` (nach dem Vorbild von `rails.ts`), nie im Client.
- Die TE-Summe je Tragschiene und die Auslastung gegen die Schienenlänge werden **berechnet**, nie gespeichert; Überlauf wird angezeigt, nicht verhindert.

### Frontansichten je Artikel

- Eine Frontansicht ist ein Symbol der Funktion `view` (`…-view:<artikel>`), ohne Anschlüsse, Einfügepunkt oben links, Breite ein Vielfaches des Rasters. Format wie `wago-front.ts`.
- **Zuordnung Gerät → Frontansicht über den Artikel:** Beim Platzieren eines Geräts auf einer Disposition schlägt das Programm Frontsymbole vor, deren Artikel zum Feld `article` des Geräts passt. Der Auftraggeber kann ein anderes wählen. Ist kein Artikel gesetzt oder keine Ansicht bekannt, bietet die Auswahl alle Ansichten und ein **Platzhalterkästchen** mit frei wählbarer Breite in TE (Kennzeichen darüber, Artikel darunter), das nicht als Fehler gilt. (Eigener Entscheid, damit Geräte nicht blockieren, für die es noch keine Ansicht gibt.)
- Darstellung wie im Beispielbild: Kennzeichen über dem Gerät, Artikelnummer darunter. Texte kommen aus dem Betriebsmittel und sind nicht im Symbol gespeichert.
- Jedes Symbol trägt Quelle, Lizenz und Prüfstatus (`unverified`, bis Mass und Anschlussbild gegen ein Datenblatt geprüft sind). Die Zeichnung ist selbst gemacht, vereinfacht und ohne Logo; Datenblätter bleiben ausserhalb des Repos.
- **Vorrat:** Die Frontansichten der Starterliste bestimmt der Auftraggeber (siehe «Offen»). Eigene Ansichten kann jeder im Symboleditor anlegen; das bestehende Symbolformat reicht (kein Anschluss, Form und Text).
- Bestehende `wago-view:*` bleiben unverändert und gelten als Ansichten dieser Art.

### Befehls- und Meldegeräte im 22,5-mm-Standard

- Frontansichten als eingebaute Bibliothek «Front 22 mm»: Drucktaster (bündig, erhaben), Leuchttaster, Leuchtschalter, Wahlschalter (2 und 3 Stellungen), Schlüsselschalter, Drehtaster, Not-Halt (Pilz), Meldeleuchte, Summer. Kennung `front22:<name>`.
- Jedes Symbol zeigt die 22,5-mm-Bohrung (Kreis, r = 1125) als Rand; die sichtbare Betätigung ist kleiner. Beschriftungsschild (Text unter dem Gerät) und Kennzeichen kommen aus dem Betriebsmittel.
- Zuordnung zu den bestehenden Schemasymbolen (`leuchttaster-s` …) nach dem Vorschlagsprinzip: Ein Gerät mit Schemasymbol «Leuchttaster Schliesser» schlägt die Ansicht «Leuchttaster» vor. Keine Schemaänderung der Schemasymbole.
- Die Farbe der Betätigung und des Leuchtmelders gehört in die Kenndaten des Geräts (wie beim Leuchttaster entschieden); Stufe 1 zeichnet neutral, die Farbe folgt nur, wenn sie dort schon steht.
- **Mass der Betätigungen (entschieden 15.12.2026):** Die Bibliothek startet mit selbst gezeichneten, geschätzten Massen für Wulst, Pilz und Schlüssel; alle Symbole `unverified`, Quelle «eigene Zeichnung». Die Bohrung von 22,5 mm ist festgelegt. Eine Prüfung gegen Datenblätter folgt nur, wenn der Auftraggeber sie liefert.
- Ob die Norm für 22,5 mm so formuliert ist («Bohrung 22,5 mm», Industriestandard), ist **nicht geprüft**; es gilt die Angabe des Auftraggebers.

### Geräte ohne Platz («ausserhalb»)

- Ein Betriebsmittel, das auf keiner Disposition und keiner Front steht, ist **nie** ein Fehler, ausser: Der Schrank hat mindestens eine Seite der Art `layout` oder `front`, das Betriebsmittel gehört diesem Schrank, ist nicht als «ausserhalb» markiert und kein Klemmenbestandteil. Dann meldet die Prüfung «nicht eingebaut» als **Hinweis** (nicht als Fehler); die Meldung nennt das Gerät und den Schrank.
- Markierung «ausserhalb» als Feld am Betriebsmittel (`devices`, Zusatzfeld `external: boolean`), setzbar im Detailfenster; Feldgeräte sind so ohne Hinweis. Nur der Server und der Client schreiben es über einen Befehl aus `shared`.
- Umgekehrt: Ein Gerät darf auf Disposition oder Front ohne Schemasymbol stehen (Betriebsmittel ohne Plan). Kein Fehler.
- Die Prüfung liegt in `shared/src/refs/` und läuft je Schrank (nicht über alle Elemente des Projekts), die Auszüge je Seite enthalten, was sie braucht (`EXTRACT_VERSION` erhöhen). Leistung mit `scripts/make-large.ts` messen.

### PDF und Dokumentation

- `DOC_PARTS` erhält die Teile `layouts` (Dispositionen) und `fronts` (Fronten); beide stehen standardmässig an und lassen sich im Exportdialog wie die anderen Teile abwählen. Der Inhaltsverzeichnis-Teil führt sie mit Seitenart auf.
- Die Bauteile, Stückliste und Auswertungen zählen **Betriebsmittel**, nicht Darstellungen: Ein Gerät, das auf Plan, Disposition und Front steht, zählt einmal. Das ist mit einem Test festzuhalten.
- Auf jeder Dispositions- und Frontseite stehen unter der Zeichnung die TE-Summen je Tragschiene bzw. die Zahl der Ausschnitte (berechnet, nicht gespeichert). Mehr Tabellen sind nicht Teil dieser Arbeit.
- Zeichnen und PDF aus `scene.ts` (kein eigener Weg).

### Schema und Verträglichkeit

- Neue Seitenarten, neue Objektarten, neues `placements.mountingRailId` und `devices.external` sind eine **Schemaänderung**: neue Schemaversion (Stand 14, Stufe 1 hebt auf 15, Stufe 2 auf 16), Migration ohne Umformung, Testdatei `fixtures/v14.voltaro` der alten Version. Neue Felder stehen im `looseObject` und verträglich zu älteren Ständen.
- `MIN_CLIENT_SCHEMA` bleibt (steht bei 6, ergänzende Änderungen haben es nie erhöht). **Ungeprüft und wahrscheinlich anders als gedacht:** `pages.type` ist ein `z.enum(PAGE_TYPES)`; ein älterer Programmstand wird eine Seite mit unbekannter Art vermutlich als ungültig auslassen und nicht als gewöhnliche Seite zeigen. Der Builder prüft das mit einer Datei der neuen Version in einem alten Stand und hält das Verhalten fest. Gilt es als unzumutbar (Seiten verschwinden bei gemischten Ständen), ist das eine brechende Änderung und läuft über Abschnitt 13 von `PLAN.md` (getrennte Namen der lokalen Speicher vor `MIN_CLIENT_SCHEMA`).

## Regeln für Platzierungen (eigene Entscheide, zu bestätigen)

- **Welche Seite nimmt was:** Auf `layout` und `front` stehen nur Ansichtssymbole (`view`) sowie Texte, Formen und Bilder. Auf Plan-Seiten bleiben Ansichten, wie sie heute erlaubt sind (WAGO-Beispiel). Die Auswahl der Seite zeigt nur Symbole, die dorthin gehören.
- **Mehrfach:** Ein Gerät darf auf einer Seite nur einmal stehen und je Seitenart auf mehreren Seiten (z. B. zwei Türen sind nicht gedacht, Disposition und Front gleichzeitig schon). Ein zweites Mal auf derselben Seite wird beim Platzieren abgelehnt.
- **Besitz der Angaben:** `article`, `tag` und die übrigen Angaben gehören dem Betriebsmittel, nie der Darstellung. Das Beschriftungsschild nimmt zunächst `label` des Betriebsmittels (vorhandenes Mehrwertfeld, keine neue Angabe).
- **Neues Gerät auf einer Dispositionsseite:** Es gehört dem Schrank der Seite.
- **Tragschiene bewegen oder kürzen:** Geräte folgen beim Verschieben der Schiene (nur y, `mountingRailId` bleibt). Beim Kürzen bleiben sie stehen und werden als überstehend angezeigt. Überlappungen werden angezeigt, nicht verhindert.
- **Platzhalterkästchen** zählen mit ihrer eingestellten Breite in TE.
- Neue HTTP-Routen sind nicht nötig. Falls doch, gehören sie in `server/test/matrix.test.ts` mit Rollentest.

## Stufen (je einzeln abzunehmen)

1. **Front:** Seitenart `front`, `panel` und `cutout`, Bibliothek «Front 22 mm», Beschriftungsschild, PDF-Teil `fronts`, Schema 15, Migration, Tests. Keine Tragschienen.
2. **Disposition:** Seitenart `layout`, `mountingRail` mit TE-Einrasten und TE-Zählung, Zuordnung über den Artikel, Platzhalterkästchen, Prüfung «nicht eingebaut», Markierung «ausserhalb», PDF-Teil `layouts`, Starterliste der Artikel-Fronten nach Vorgabe des Auftraggebers.

## Offen (Auftraggeber)

1. **Starterliste der Artikel für Stufe 2:** Welche Hersteller und Artikel zuerst (z. B. Leitungsschutzschalter, FI, Schütze, Netzteile, Klemmenblöcke)? Das Programm kann nur Fronten zeichnen, für die ein Datenblatt oder ein Mass vorliegt; Datenblätter liegen ausserhalb des Repos. Ohne Vorgabe beginnt Stufe 2 mit Platzhalterkästchen und den vorhandenen WAGO-Fronten.
2. **Massstab und Format (entschieden 15.12.2026):** Seitenmassstab 1:1, 1:2, 1:5, 1:10 je Seite einstellbar (Standard 1:5), Zeichenfläche wie die anderen Formate, Masse in der Zeichnung in echten Millimetern, das PDF druckt den Massstab im Schriftfeld. Zusammen mit dem A4-auf-A3-Faktor (`2026-12-01-a4-massstab-design.md`) gilt: Der Seitenmassstab bezieht sich auf die Zeichenfläche; der Faktor für A4 kommt in der Ausgabe dazu und wird im Schriftfeld als Gesamtmassstab genannt. Der Builder legt die Rechnung fest und zeigt ein Beispiel.
3. **Beschriftungsschilder:** Nur ein Text unter dem Gerät, oder zusätzlich ein Schildformat (Breite, Zeilen)? Vorschlag: Text, Schildformat später.
4. **Ob die Seitenart je Schrank auf eine Zeichnung beschränkt** oder mehrfach sein soll: Vorschlag mehrfach.

## Eigene Entscheide, zu bestätigen

- Namen `panel`, `mountingRail`, `cutout`, `external`; Seitenarten `layout`, `front`.
- Zuordnung über den Artikel als Vorschlag mit Platzhalterkästchen statt Pflicht.
- Meldung «nicht eingebaut» als Hinweis, nicht als Fehler.
- Teilungseinheit 17,5 mm, Hutschiene nur 35 mm.
- PDF-Teile `layouts` und `fronts` getrennt abschaltbar.
