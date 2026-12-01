# Schienen, mehrpolige Leitung, Zeilen A–F und Verweisformat

Stand 30.11.2026, vom Auftraggeber freigegeben. Vorlage: Schema «UV Halle 1.0» des Auftraggebers (liegt nicht im Repo).
Herkunft je Punkt: **[A]** vom Auftraggeber gesagt oder bestätigt, **[V]** Vorschlag in diesem Entwurf.

## Absicht

Potenziale sind heute nicht intuitiv: Man wählt sie je Leitung in den Eigenschaften und verknüpft auf jeder Folgeseite
zwei Abbruchstellen von Hand. Gewünscht ist die gewohnte durchgehende Sammelschiene oben auf der Seite, ebenso für
Busse (LoxLink, Loxone Tree, KNX usw.), dazu die vertikale Beschriftung am linken Rand. [A]

## Ziele

1. Ein Schienensatz liegt mit zwei Klicks: Satz wählen, Höhe anklicken. [A]
2. Pfeile und Verweise zu den Nachbarseiten entstehen selbst und stimmen auch nach Einschieben, Umsortieren oder Löschen von Seiten. [A]
3. Abgriffe folgen der Schiene, wenn man sie verschiebt. [V]
4. Zeilen A–F am linken Rand. [A]
5. Mehrere Pole in einem Zug verbinden, statt jedes Potenzial einzeln zu ziehen. [A]
6. Verweisschreibweise `13.1` oder `13/1` je Projekt. [A]

## Nicht-Ziele

- Senkrechte Schienen; Schienen ausserhalb von Stromlaufplänen.
- Potenziale, die selbsttätig durch Sicherungen oder Geräte weiterlaufen (ausser der N/PE-Regel beim Zeichnen).
- Verweise mit Zeile (`13.1A`). A–F dienen nur der Orientierung. [A]
- Automatisches Ersetzen bestehender Abbruchstellen.
- Klemmenblöcke, Loxone-Symbole, WAGO und Netzwerk: eigene Entwürfe, in dieser Reihenfolge.

**Was misslingen hiesse:** Ein Abgriff hängt nach dem Verschieben optisch an der Schiene, elektrisch aber nicht; oder ein
Pfeil zeigt auf eine Seite, die nicht weiterführt.

## Randbedingungen

- Regeln aus `CLAUDE.md`: ein Besitzer je Information, Abgeleitetes nie speichern, Verweise über IDs, Änderungen nur über Befehle, weiches Löschen.
- Nur ergänzende Schemaänderung. `MIN_CLIENT_SCHEMA` bleibt 6, weil getrennte lokale Speicher fehlen.
- Keine Behauptung von Normkonformität. Linienarten sind Darstellung, keine Normaussage.

## Wege

| Weg | Abwägung |
|---|---|
| **1. Schiene als eigenes Objekt: gewählt [A]** | Verweise abgeleitet, Schiene bleibt ein Stück; neues Dateiformat, am meisten Arbeit |
| 2. Werkzeug aus Abbruchstellen und Leitungen | Schnell gebaut; jeder Abzweig zerteilt die Schiene, Verknüpfungen veralten |
| 3. Schienen je Schrank, überall eingeblendet | Wenig Klicks; passt nicht zu Seiten mit eigenen Schienen |

## Verhalten

### Schienensätze

- Eingebaut: 3L+N, 3L+N+PE, L+N+PE, 3L, N+PE, PE, 24V/0V, KNX, LoxLink, Tree, DALI. Eigene Sätze je Projekt. [A]
- Beim Wählen sind die Namen vor dem Platzieren änderbar (`DA+ 1`, `DA+ 2`). Gleichnamige Potenziale werden verwendet, sonst angelegt. [V]
- Namen in den Sätzen: `KNX +`/`KNX -`, `LoxLink +`/`LoxLink -`, `Tree WH`/`Tree GN`, `DA+`/`DA-`, `24V DC`/`0V`. [V]

### Platzieren und Bearbeiten

- Werkzeug «Schiene» (Taste S) in der Werkzeugleiste, Vorschau am Mauszeiger, Abstand 7,5 mm im Raster. Vorgabe ganze Blattbreite, Enden ziehbar. [V]
- Auf einer Seite ohne Schienen: «Schienen der Vorseite übernehmen». Die Kopien sind eigenständig. [V]
- Leitungswerkzeug: Ein Klick auf eine Schiene setzt einen Abgriff oder beendet dort die Leitung.
- Verschieben geht senkrecht. Abgriffe wandern in der Höhe mit, ihre waagrechte Lage bleibt.
- Verkürzen unter einen Abgriff ist möglich; der Abgriff wird als Fehler gemeldet, nicht verschoben.
- Löschen einer Schiene lässt die Leitungen stehen und meldet ihre Abgriffe. Rückgängig stellt alles wieder her.

```
   |  1  |  2  |  3  | ...           |  8  |
 A | 11.8 ▶ L1 ──●────────●──────────▶ 13.1
   | 11.8 ▶ N  ─ ─ ─ ─ ─ ─ ● ─ ─ ─ ─ ▶ 13.1
 E | 24.8 ▶ KNX + ───────────●───────▶ 101.1
```

### Mehrpolige Leitung

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Verworfen: selbsttätiges Verbinden beim Platzieren (hilft nur an Schienen, müsste bei einpoligen Geräten die Phase raten) und Sammelleitung als einzelner Strich (verliert die Adern für Klemmenplan und Kabel).

- Polzahl im Leitungswerkzeug mit den Tasten 1 bis 5. Voreingestellt ist die Polzahl des angeklickten Geräts.
- Klick auf den ersten Pol, dann auf das Ziel des ersten Pols. Funktioniert zwischen Schienen, Geräten und Klemmen.
- Zuordnung der Reihe nach: Schienen von oben nach unten, Anschlüsse und Klemmen von links nach rechts. Anschluss «N» oder «PE» geht immer an N oder PE; ein 2-poliger FI/LS ab L2 verbindet L2 und N.
- Vorschau aller Leitungen vor dem Klick. Ein Pol ohne Gegenstück ist rot und wird nicht gezeichnet.
- An Ecken laufen die Leitungen gestaffelt, ohne sich zu überdecken.
- Es entstehen einzelne Verbindungen mit eigener Nummer, Farbe und Kabelader, in einem Befehl (ein Rückgängig-Schritt).

### Verschiebbare Beschriftungen

Vom Auftraggeber am 30.11.2026 gewünscht: **alle** Beschriftungen einzeln verschiebbar, weil sie vor allem bei QElectroTech-Symbolen auf der Zeichnung liegen. [A]

- Betrifft Kennzeichen, Anschlussbezeichnungen, Querverweise (samt Potenzialname an Abbruchstellen) und jede Zeile des Kontaktspiegels. [A]
- Ziehen mit der Maus, unabhängig vom Symbol. Ein Klick ohne Ziehen springt bei Verweisen weiterhin zum Ziel. [V]
- Die Verschiebung gilt je Darstellung und je Text, wandert mit dem Symbol mit und bleibt beim Drehen in Blattrichtung gleich. [V]
- «Beschriftungen zurücksetzen» in den Eigenschaften. Schrittweite 0,5 mm. [V]
- Bildschirm und PDF zeigen dasselbe. Kopieren und Makros nehmen die Verschiebungen mit. [V]
- Nicht enthalten: Leitungsbeschriftungen (Adernummer, Farbe) und Beschriftungen der Schienen. [V]

Gespeichert an der Darstellung als flache Felder `label:<Schlüssel>` = `[dx, dy]` gegenüber der Vorgabelage, damit gleichzeitiges Verschieben zweier Texte nichts verliert. Teil von Dateiformat 7; der Seitenauszug bleibt unberührt.

### Zeichenhilfen

Vom Auftraggeber am 30.11.2026 bestätigt. [A]

- **Fadenkreuz:** Beim Verbinden, Platzieren und Verschieben laufen zwei dünne Linien durch den Mauszeiger über das ganze Blatt, gerastet auf 2,5 mm. Nicht im PDF.
- **Leitungen auseinanderziehen:** Ein Teilstück wird quer zu seiner Richtung gezogen. Die Enden bleiben angeschlossen, die Ecken passen sich an. «Verlauf zurücksetzen» stellt die selbsttätige Führung wieder her.

### N, PE und Farben

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Ersetzt die frühere Regel, wonach hinter Geräten das Potenzial immer von Hand gesetzt wird.

- Beginnt oder endet eine neue Leitung an N oder PE (Schiene, Anschluss oder Klemme), erhält sie dieses Potenzial selbsttätig; damit gilt die Linienart auch hinter Geräten.
- Jedes Potenzial hat wahlweise eine Farbe. Schiene und Leitungen übernehmen sie, einzelne Leitungen lassen sich abweichend färben.
- Ohne gewählte Farbe ist alles schwarz. Bildschirm und PDF gleich; PDF-Export wahlweise schwarzweiss.
- Die Aderfarbe (Kürzel an der Leitung) bleibt eine eigene Angabe und färbt nichts.

### Anschlussnummern der Kontakte

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Fehler heute: Jeder Kontakt behält die feste Nummer seines Symbols, mehrere Kontakte eines Geräts heissen gleich.

- Wird ein Kontakt einem Gerät zugeordnet, erhält er die kleinste freie **Ordnungsziffer** dieses Geräts (über alle Seiten und alle Kontaktarten). Die **Funktionsziffer** kommt vom Symbol: Öffner 1/2, Schliesser 3/4, Wechsler 1/2/4. Beispiel in dieser Reihenfolge: Öffner 11/12, Öffner 21/22, Schliesser 33/34, Wechsler 41/42/44.
- Löschen oder Lösen eines Kontakts ändert die anderen nie. Die frei gewordene Ordnungsziffer erhält der nächste neue Kontakt.
- Von Hand gesetzte Nummern sind fixiert; ihre Ordnungsziffer gilt als belegt. Verschieben ändert nichts.
- Doppelte Anschlussnummern an einem Gerät meldet die Prüfung. «Anschlüsse neu nummerieren» zählt automatische Nummern in Blattreihenfolge neu, mit Vorschau.
- Hauptkontakte (1 bis 6) bleiben unverändert.

### Freitext am Betriebsmittel

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Der vorhandene «Verwendungszweck» dient als Freitext: Er steht ohne Aufklappen direkt unter dem Kennzeichen, erscheint in der Betriebsmittelauswahl (`-105K3 · Audio ELA`) und wird bei der Suche gefunden. Kein neues Feld, nicht auf dem Schema.

### Abschlaufen an Anschlüssen

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Hängen zwei Leitungen am selben Anschluss oder an derselben Klemme, läuft die zweite standardmässig schräg weg, ohne Punkt. Ein Abzweig mitten auf einer Leitung bleibt ein Punkt. Je Leitung zwischen «Punkt» und «durchgeschlauft» umschaltbar. Nur Darstellung; Netzliste und Klemmenplan bleiben gleich.

- Normal läuft die älteste Leitung des Anschlusses, die nicht auf «durchgeschlauft» steht, sonst die älteste. Alter nach Kennung (UUIDv7); beim Teilen erben die Hälften das Alter (`origin`). [V]
- Das erste Teilstück der übrigen rückt um 2,5 mm je belegter Stelle zur Seite (zur Abbiegung hin) und läuft auf den letzten 2,5 mm schräg ein. Gleich verlaufende Querstücke rücken näher zum Anschluss. Eine gerade Leitung springt vor dem anderen Ende rechtwinklig zurück; an einem durchgeschlauften Abgriff läuft sie dort schräg ein. [V]
- Ein verschobener Weg darf kein fremdes Netz, keine Schiene und keinen fremden Anschluss berühren oder decken, wo es der logische Weg nicht tut. Sonst: anderer Abstand, andere Seite, 1,25 mm, zuletzt unverschoben mit Punkt. Die älteste Leitung wählt zuerst. [V]
- Bestehende Zeichnungen erhalten die neue Darstellung; freigegebene Revisionen bleiben unverändert.
- Verbindungspunkte werden nach dem gezeichneten Weg gesetzt; ein Abzweig an einem eigenen Verbindungspunkt behält seinen Punkt. [V]

### Einrasten auf die Felder

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Zwei getrennte Schalter «Zeile mittig» und «Spalte mittig», anfangs aus. Beim Platzieren und Verschieben rastet der Einfügepunkt (bei mehrpoligen Geräten der erste Pol) auf die Mitte der Zeile bzw. Spalte, auf 2,5 mm gerundet.

### Zeitrelais, Schrittschalter, verzögerte Kontakte

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Grundbibliothek, Gruppe «Schütze und Relais», Kennbuchstabe K, selbst gezeichnet, `unverified`.

- Spulen A1/A2: ansprechverzögert, rückfallverzögert, ansprech- und rückfallverzögert, Schrittschalter (Stromstossrelais). Verhalten wie die Relaisspule (Kontaktspiegel, Nummerierung).
- Kontakte: Schliesser und Öffner, je ansprech- und rückfallverzögert. Funktionsziffern verzögerter Schliesser 7/8, verzögerter Öffner 5/6; Ordnungsziffer gerätweit wie bei allen Kontakten.

### Projektbaum nach Standort

Vom Auftraggeber am 30.11.2026 bestätigt. [A] Jeder Schrank hat die freiwilligen Freitextfelder Gebäude, Gebäudeteil und Raum. Der Projektbaum lässt sich zwischen «nach Anlage» (wie bisher) und «nach Standort» umschalten. Kennzeichen und Verweise bleiben unverändert. Die Angaben sind wahlweise in Schriftfeld und Deckblatt verwendbar. Frei anlegbare Ordner sind nicht vorgesehen.

### Nacharbeit vom 01.12.2026

Vom Auftraggeber bestätigt. [A] Geht den früheren Abschnitten vor.

- **Höchstens zwei Leiter** je Geräteanschluss und je Klemmenseite. Begründung des Auftraggebers: NIN; der Wortlaut ist nicht geprüft. Eine dritte Leitung wird beim Zeichnen nicht angenommen (Anschluss rot, «Anschluss belegt (2 Leiter)»); volle Pole werden beim mehrpoligen Verbinden nicht gezeichnet. Bestehende Überbelegung (Einfügen, gleichzeitiges Arbeiten) meldet die Prüfung, gelöscht wird nichts. Schienen sind unbegrenzt. Abzweige mitten auf einer Leitung bleiben erlaubt und werden nicht gemeldet. Die erste Leitung läuft gerade, die zweite schräg.
- Schienensatz LoxLink heisst `LoxLink BU` / `LoxLink WH` (offizielle Bezeichnungen).
- Fadenkreuz auch beim Schienen- und Textwerkzeug.
- Wird ein Teilstück an einem Schienenabgriff zur Seite gezogen, wandert der Abgriff auf der Schiene mit.
- Eigene Schienensätze lassen sich umbenennen und löschen; eingebaute nicht.
- **«Spalte mittig»** rastet nicht den Symbolursprung ein, sondern den **linkesten Anschluss** (bevorzugt unter den nach oben oder unten zeigenden Anschlüssen; ohne Anschluss den Ursprung). So stehen U1 eines Motors und der erste Pol eines Schalters in derselben Flucht. Gilt beim Platzieren, Einfügen und Verschieben. «Zeile mittig» bleibt beim Ursprung.
- **Schienen einfügen** bei aktivem «Zeile mittig»: Der ganze Satz liegt mittig in der Zeile unter dem Zeiger.
- **QElectroTech-Texte:** um 90 oder 270 Grad gedrehte Texte stehen senkrecht; Schriftgrössen ab 0,5 mm bleiben erhalten; läge das Kennzeichen innerhalb der Zeichnung, kommt es links daneben. Neuimport nötig.

### Fortsetzung

- Nachbar ist die nächste bzw. vorherige Seite **desselben Schranks** mit einer Schiene desselben Potenzials; Seiten dazwischen dürfen fehlen. [A]
- Links steht der Verweis auf das rechte Ende des Vorgängers, rechts der auf das linke Ende des Nachfolgers. Ohne Nachbar kein Pfeil. Ein Klick springt, im PDF als interner Link.
- Mehrere Schienen desselben Potenzials auf einer Seite: links und rechts trägt nur die äusserste den Pfeil. [V]
- Alle Schienen eines Potenzials in einem Schrank bilden ein Netz. Über Schrankgrenzen geht es per Klemme oder Abbruchstelle weiter. [A]

### Darstellung

- Potenzial trägt Linienart (durchgezogen, gestrichelt, strichpunktiert) und Abgriffart (Punkt, durchgeschlauft). [A]
- Vorgaben: N gestrichelt, PE strichpunktiert, LoxLink durchgeschlauft, alles andere durchgezogen mit Punkt. [A]
- Durchgeschlauft: Die letzten 2,5 mm vor der Schiene laufen schräg nach rechts, ohne Punkt. [V]
- Leitungen im Netz einer Schiene übernehmen deren Linienart bis zum nächsten Gerät. Dahinter gilt das Potenzial, das man der Leitung von Hand gibt. [V]
- Bei widersprüchlichen Potenzialen durchgezogen.

### Klemmenplan und Ziele

- Abgriff «Punkt»: Ziel ist der Potenzialname, nicht jedes Gerät an der Schiene. [V]
- Abgriff «durchgeschlauft»: Ziele sind die Nachbarn links und rechts auf dieser Schiene, am Rand der Verweis zur Nachbarseite. [V]

### Kopieren und Makros

Ein Abgriff merkt sich im Ausschnitt sein Potenzial. Beim Einfügen hängt er sich an die Schiene desselben Potenzials auf
der Zielseite, sofern sie an dieser Stelle liegt, sonst wird er ein freier Verbindungspunkt. Schienen selbst werden nicht mitkopiert. [V]

### Prüfungen

Neu: Abgriff ausserhalb der Schiene, Abgriff an gelöschter Schiene, Schiene ohne gültiges Potenzial, zwei überlappende
Schienen auf gleicher Höhe. Ergänzt: Potenzialwiderspruch berücksichtigt Schienen, «offenes Ende» zählt gültige Abgriffe nicht.

### Zeilen A–F

- Im Heftrand links vom Rahmen (15 bis 20 mm). So verschiebt sich keine bestehende Zeichnung, anders als im Vorbild, wo das Band innen liegt. [V]
- Anzahl je Format (Projekt, übersteuerbar je Schrank), 0 bis 10, 0 = aus. Vorgabe 6 (A3 quer, A4 hoch) und 4 (A4 quer). Auch bestehende Projekte zeigen sie; freigegebene Revisionen bleiben unverändert. [V]

### Verweisformat

Projekteinstellung `13.1` (Vorgabe) oder `13/1`. Gilt überall: Blatt, Klemmenplan, Listen, PDF. In einen anderen Schrank
bei `/`: `+S2 13/1`, damit nicht zwei Schrägstriche aufeinandertreffen. [V]

## Datenmodell

| Wo | Inhalt |
|---|---|
| Seite, neue Art `rails` | `potentialId`, `y`, `x1`, `x2`, `deletedAt`; `x1 < x2`, alles im Raster |
| Seite, `junctions` | neu `railId` (optional) = Abgriff |
| Seite, `connections` | neu `join` (`dot`/`loop`, optional) und `origin` (ursprüngliche Leitung beim Teilen, optional) |
| Struktur, `potentials` | neu `style`, `tap` (optional) |
| Struktur, neue Art `railSets` | `name` (Mehrwertfeld), `order`, `entries` (Name, Linienart, Abgriffart) |
| Struktur, Einstellungen und Schrank | `rowsA3L`, `rowsA4P`, `rowsA4L`; nur Projekt: `refFormat` |

- Die Höhe eines Abgriffs gehört der Schiene. `readPage` setzt sie ein; das gespeicherte `pos` liefert nur x. Bei gelöschter Schiene gilt deren letzte Höhe, fehlt sie ganz, das gespeicherte `pos`.
- Alte Programmstände sehen Abgriffe als Verbindungspunkte und keine Schienen; sie können dabei nichts verlieren.
- Dateiformat Version 7, Migration ohne Umformung, Testdatei `v6.voltaro`. `EXTRACT_VERSION` 7; Clients auf Schema 6 lesen dieselben Auszüge, darum behalten vorhandene Felder ihre Form und neue haben Vorgaben.
- Fortsetzungen: Seitenauszug enthält die Schienen, projektweit nur ein Verzeichnis je Schrank und Potenzial. Keine Schleife über alle Elemente.

## Nachweise

- Vitest: Abgriff folgt; Fortsetzung bei Lücke, Einschub, Umsortieren, Löschen; Schrankgrenze; Widerspruch; Klemmenplanziele beider Abgriffarten; Einfügen mit und ohne passende Schiene; beide Verweisformate; Migration.
- Zufallstest um Schienen erweitert (gleichzeitiges Verschieben, Löschen, Abgreifen).
- Mehrpolig: Zuordnung 1 bis 5 Pole, N/PE, fehlende Gegenstücke, gestaffelte Ecken, ein Rückgängig-Schritt.
- Playwright: Satz platzieren, vierpolig abgreifen, abgreifen, zweite Seite, Verweis anklicken; PDF mit Links.
- Leistung mit `scripts/make-large.ts`, Vergleich mit dem bisherigen Wert (2000 Seiten, Median 41 ms).
- Nachbau zweier Seiten nach dem Aufbau der Vorlage (Kraftabgänge, Buskomponenten), Sichtprüfung durch den Auftraggeber.

## Dem Umsetzenden überlassen

Lage der Bedienelemente im Detail, Beschriftungsgrössen, interner Aufbau des Verzeichnisses, Form des strichpunktierten Musters.
Eigene UI-Texte liegen in `packages/shared`. `PLAN.md` und Benutzerhandbuch werden nachgeführt.
