# Schutzorgane nachbessern: Rechtsklick-Menü, Umbruch, allpoliges Verbinden

Aus der Abnahme des Auftraggebers am 01.12.2026 (Bildschirmfoto Schutzorgane). Auswahl: «Schaltflächen in Schritten», Aufruf über Rechtsklick; Menü auch mit Verwendungszweck und den übrigen Angaben (Auftraggeber, 02.12.2026).

## Absicht
Die Auswahl der Kenndaten per Aufklappliste (bis 150 Einträge) ist mühsam. Betriebsmittel der Schutzorgane sollen sich per Rechtsklick schnell ausfüllen lassen. Lange Kenndaten laufen ins Nachbarsymbol. Allpoliges Verbinden geht bei einigen Symbolen nicht.

## Verhalten
1. **Rechtsklick-Menü** auf eine Darstellung eines Betriebsmittels der Kategorie «Schutzorgane» (kein Betriebsmittel ohne Kennung, keine Klemme): kleines Fenster an der Mausposition (Browser-Menü unterdrückt, schliesst mit Escape, Klick daneben, Wechsel der Auswahl; wählt die Darstellung an).
   - **Kenndaten in Schritten** (Reihen von Schaltflächen, ein Klick je Teil, der zusammengesetzte Wert steht oben und wird mit «Übernehmen» oder beim letzten Schritt gesetzt): LS = Charakteristik (B, C, D, K) + Strom; FI = Strom, Fehlerstrom, Typ (A, F, B); FI/LS = Charakteristik + Strom (Rest fest: 30 mA, Typ A); Sicherung = Bauform, Klasse, Strom. Die Schritte leiten sich aus `ratingSuggestions` ab (keine zweite Wertetabelle). Darüber «Zuletzt im Projekt verwendet» als Schnellwahl (`usedRatings`). Wert löschen ist möglich; Freitext im Feld darunter.
   - **Weitere Angaben als Eingabefelder:** Beschriftung, Verwendungszweck, Typ, Hersteller, Artikelnummer (die Betriebsmittelangaben `label`, `purpose`, `type`, `manufacturer`, `article`), wirken wie die Felder im Detailbereich (Mehrwertfelder, Konflikte wie dort).
   - Dieselben Schaltflächenreihen erscheinen auch im Detailbereich unter «Kenndaten».
2. **Umbruch der Kenndaten** auf dem Schema: bei « / » in Zeilen, sonst nach Wörtern (höchstens etwa 12 Zeichen je Zeile), von oben nach unten unter dem Kennzeichen; Verhalten sonst unverändert (verschiebbar, Spulenverweis).
3. **Allpoliges Verbinden:** alle Symbole der Bibliothek systematisch prüfen (Anschlüsse gleicher Richtung, Rollen nach Anschlussname); wo es mit mehreren Potenzialen nicht funktioniert, beheben (z. B. nummerierte Anschlüsse von FI, Überspannungsableiter, N-Anschlüsse `N`/`N2`).

## Nicht-Ziele
Kein allgemeines Kontextmenü für alle Objekte (nur dieses), keine neuen Symbole (FI 2-polig, N-Trenner folgen im Paket Schutzorgane), keine Normwerte neu prüfen.

## Ansätze
(a) Schritte + Rechtsklick (gewählt). (b) Aufklappliste mit Filter: verworfen, bleibt mühsam. (c) Vollständiges Kontextmenü: grösserer Umfang, später.

## Dem Bauenden überlassen
Aufbau und Platzierung des Fensters (am Rand klemmen), Tastaturbedienung, Aufteilung der Schritte aus den Vorschlagswerten.
