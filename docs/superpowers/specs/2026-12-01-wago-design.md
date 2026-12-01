# WAGO 750: Entwurf

Freigegeben vom Auftraggeber am 01.12.2026 («passt, zeichne auch gleich die front, damit das als baugruppe auch visualisiert werden kann»). Bibliothek «WAGO 750», Kennbuchstabe K, `unverified`, Version 1.

**Quellen** (wago.com, abgerufen 01.12.2026, nicht im Repo): je Modul das Datenblatt `d0750…`/`d0753…`, je PFC das Handbuch `m07508…`. Die Quelle am Symbol nennt die Datei.

**Umfang:** PFC100, PFC200 und PFC300, KNX (750-849, 750-889, 753-646), DI, AI, DO und AO samt 14xx und 15xx, Endmodul 750-600, Busverlängerung 750-627 und 750-628. Ex-i-Module in diesen Nummernbereichen sind dabei. Ohne XTR.

## Schemasymbol

- **Ein Symbol je Grundnummer** (gewählt) statt je Bestellnummer: Varianten mit anderer Einstellung oder anderem Temperaturbereich haben dieselben Klemmen. Zeigt ein zweites Blatt andere Klemmen, gibt es ein eigenes Symbol (750-455/020-000, 750-482/000-001, 750-508/020-001, 750-600/000-001).
- **Anschlussname** = Klemmennummer und Bezeichnung (`1 DI 1`); das Zusammenziehen ist eigen. Nur die Bezeichnung steht, wo das Blatt keine Nummern zeigt, die Nummern mehrfach vorkommen (750-495, 750-522) oder die Bezeichnung selbst eine Kontaktnummer ist (Relais).
- Alle Klemmen unten, nach Nummer. Klemmen ohne Bezeichnung entfallen, ebenso die seitlichen Leistungskontakte.
- Das Erdzeichen heisst wie im PFC-Handbuch `Erde`.
- Flachbandmodule: ein Anschluss für den Stecker, dazu 21 und 22.
- PFC: Einspeiseklemmen unten, Netzwerk und Feldbus oben. Bei RS-232/485, CAN und PROFIBUS steht je belegtem Kontakt ein Anschluss (`X3.3 TxD/A`); der Punkt ist eigen.

## Front

- Je Modul ein zweites Symbol `wago-view:…` in eigenen Kategorien («Front …»), ohne Anschlüsse, einfarbig, selbst gezeichnet aus derselben Tabelle: Gehäuse, Anzeigen, Klemmen mit Nummer und Bezeichnung, Typ. Kein Logo.
- **Masse:** Höhe 100 mm; Breite nach Datenblatt, auf das 2,5-mm-Raster gerundet (12 → 12,5 mm). So stossen Module bündig aneinander. Damit ist die Front nicht masshaltig. Wo die Breite im Blatt fehlt (PFC der 2. Generation, PFC300), gilt die des gleich aufgebauten Geräts; sie ist nach dem Bild angenommen.
- Einfügepunkt ist die Ecke oben links.
- **Dasselbe Betriebsmittel:** Die Front wird über «Betriebsmittel» dem Schemasymbol zugeordnet. Neue Symbolfunktion `view` (aus der Kennung): Eine Ansicht ist nie Hauptdarstellung, wenn das Gerät auch im Schema steht; Stückliste, Legenden und Verweise richten sich nach dem Schemasymbol.

**Wege:** Front als eigenes Symbol (gewählt); Front als Schemasymbol, dann lägen die Klemmen mitten in der Zeichnung und liessen sich nicht verdrahten; ein eigener Baugruppen-Editor, der erst lohnt, wenn die Schrankansicht ein eigenes Thema wird.

**Nicht enthalten:** automatisches Zusammenstellen eines Knotens, masshaltige Schienenpläne, Farben.
