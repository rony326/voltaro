# Entwurf: Aderfarben mit Farbtabelle und Vererbung

Stand 01.12.2026, vom Auftraggeber freigegeben. [A] = vom Auftraggeber entschieden, [V] = Vorschlag.

## Ziel

Farbe und Farbbezeichnung werden einmal am Potenzial gewählt und gelten für alle Leitungen dahinter, ohne Eingabe je Leitung. Das Projekt führt dazu eine eigene Tabelle der Farben und ihrer Nutzung. [A]

Nicht Teil davon: Kabeladern und ihre Farbfelder, Klemmenfarben, Prüfung gegen Normen, Vererbung über Abbruchstellen auf andere Seiten (das Potenzial einer Abbruchstelle färbt aber die eigene Seite).

## Ansätze

| Ansatz | Abwägung |
|---|---|
| **Eigene Einträge, Potenzial und Leitung verweisen per ID** (gewählt, [V]) | Änderung an der Tabelle wirkt überall; gleichzeitiges Bearbeiten bleibt verlustfrei |
| Werte beim Auswählen ins Potenzial kopieren | einfacher, aber spätere Änderungen kommen nicht an |
| Tabelle als Projekteinstellung | letzter Stand gilt, gleichzeitige Änderungen gehen verloren |

## Farbtabelle

Je Eintrag: Kürzel, Farbe, zweite Farbe (wahlweise), Nutzung (Freitext), Reihenfolge. Anlegen, ändern, umsortieren, weich löschen. Vorlage [A]; die Nutzung ist **gegen keine Norm geprüft** (PLAN F-08):

| Kürzel | Farbe | Zweite | Nutzung |
|---|---|---|---|
| BR | `#8b4513` | | L1 |
| SW | `#000000` | | L2, Laststromkreise |
| GR | `#808080` | | L3 |
| HBL | `#3d9be9` | | N |
| GNGE | `#2e9e3f` | `#f2d500` | PE |
| RT | `#d32f2f` | | Steuerspannung AC |
| DBL | `#0d2f81` | | Steuerspannung DC (+) |
| WS-DBL | `#ffffff` | `#0d2f81` | 0 V der Steuerspannung DC |
| WS-RT | `#ffffff` | `#d32f2f` | Rückleiter der Steuerspannung AC |
| OR | `#ef6c00` | | Fremdspannung (bleibt bei ausgeschaltetem Hauptschalter) |
| WS | `#ffffff` | | frei |
| VI | `#7b1fa2` | | frei |

- Neue Projekte erhalten die Vorlage. Bestehende Projekte erhalten sie über «Standardtabelle übernehmen». [V]
- Dabei und beim Setzen jedes Schienensatzes (auch eigener) erhalten Potenziale **ohne** Farbe den passenden Eintrag nach Namen (L1, L2, L3, N, PE). Vorhandene Werte bleiben. [V]

## Zuordnung

- Am Potenzial und an der Leitung wählt man einen Eintrag oder «keine». Die Wahl an der Leitung geht vor. [A]
- Bisherige freie Farbwerte (Potenzial, Leitung) wirken weiter und erscheinen als «eigene Farbe», bis ein Eintrag gewählt wird. [V]
- Das bisherige Textfeld «Aderfarbe» einer Leitung bleibt; ist es ausgefüllt, steht sein Text anstelle des Kürzels. [V]

## Vererbung [A]

Farbe, Kürzel und Linienart laufen vom Potenzial (Schiene, von Hand an der Leitung oder an einer Abbruchstelle gesetzt) durch Pole, die denselben Leiter weiterführen, und weiter über die nächsten Leitungen:

- Sicherung (1- und 3-polig), Leitungsschutzschalter, FI, FI/LS, Motorschutzschalter, Überlastrelais, Hauptkontakte, Hauptschalter, Klemmen, Steckverbinder (letzte drei einschliesslich Zuordnung [V]).
- Je Pol getrennt: 1→2, 3→4, 5→6, N→N.
- Sie endet an Verbrauchern, Wandlern, Spulen, Überspannungsableitern, Steuerkontakten und an Hersteller- oder importierten Symbolen.
- Eine Leitung mit eigenem Potenzial (Schiene oder von Hand, über Verbindungspunkte bis zum nächsten Gerät) behält es immer. Vererbt wird nur an Leitungen ohne eigenes Potenzial; sie sind Quelle und Grenze zugleich: Hinter ihnen läuft nichts Fremdes weiter.
- Erreichen eine Leitung ohne eigenes Potenzial über diesen Weg verschiedene Potenziale, bleibt sie schwarz und ohne Kürzel.
- Das Potenzial einer Abbruchstelle ist Quelle wie eine Schiene: Das Netz an ihrem Anschluss nimmt es als eigenes Potenzial; widerspricht es einem anderen eigenen Potenzial des Netzes, bleibt das Netz schwarz ohne Kürzel. [A]
- Gilt je Seite. [V]
- **Nur Darstellung:** Netzliste, Prüfungen, Klemmenplan und Listen ändern sich nicht. [V]

## Darstellung [A: Linie und Kürzel]

- Linie in der Farbe; zweifarbig als abwechselnde Abschnitte. Gestrichelte und strichpunktierte Linien behalten ihre Lücken.
- Weiss wird als Hellgrau gezeichnet, damit es sichtbar bleibt. [V]
- Kürzel **einmal je zusammenhängender Leitung** zwischen zwei Geräten, am längsten geraden Stück.
- Im Projekt abschaltbar («Farbkürzel anzeigen», Vorgabe ein).
- Schwarzweiss-PDF: ohne Farben, Kürzel bleiben.

## Dokumentation

Eigenes Blatt «Farben» je Schrankdokumentation mit Kürzel, Farbmuster und Nutzung aller Einträge; entfällt bei leerer Tabelle. [A, Umfang V]

## Verhalten bei Sonderfällen

- Gelöschter Eintrag, auf den noch verwiesen wird: Leitung schwarz, Hinweis in den Prüfungen. Nichts wird bereinigt.
- Doppelte Kürzel und widersprüchliche gleichzeitige Änderungen: Hinweis mit Sprung zur Auflösung.
- Freigegebene Revisionen bleiben unverändert. Nur Bearbeiter und Admin ändern die Tabelle.

## Datenmodell

Neue Objektart in der Struktur, Verweisfeld an Potenzial und Leitung, Schema 8 mit Migration und Testdatei 7. Nur zusätzliche, wahlfreie Felder; `MIN_CLIENT_SCHEMA` bleibt 6. Die Zuordnung der durchgehenden Pole hängt an der Kennung der eingebauten Symbole und gilt damit auch für bereits platzierte. Die Auswertung bleibt je Seite.

## Offen für die Umsetzung

Aufbau der Oberfläche der Tabelle, Befehlsnamen, Länge der abwechselnden Abschnitte.
