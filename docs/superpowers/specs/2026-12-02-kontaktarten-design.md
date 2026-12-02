# Weitere Kontaktarten (Paket 3 der Symbolergänzung)

## Zweck

Die Grundbibliothek soll möglichst vollständig werden (Auftraggeber, 02.12.2026). Paket 3 ergänzt Kontaktarten, die
an Schützen, Relais und Sensoren häufig vorkommen. Vorlage ist die Liste der Symbolarten aus den drei PDFs; gezeichnet
wird selbst im kompakten Voltaro-Stil. Keine Vorlagenbilder vorhanden: gebräuchliche Darstellung, Sichtprüfung durch
den Auftraggeber vor dem Commit.

## Symbole

| Kennung | Name | Gruppe | Buchstabe | Anschlüsse | Darstellung | Funktion |
|---|---|---|---|---|---|---|
| `schliesser-voreilend` | Schliesser voreilend | Kontakte | K | 13/14 | Schliesser, Querstrich am Ende des Schaltstücks | contact |
| `oeffner-nacheilend` | Öffner nacheilend | Kontakte | K | 21/22 | Öffner, Querstrich am Ende des Schaltstücks | contact |
| `wechsler-ansprech` | Wechsler ansprechverzögert | Kontakte | K | 15/16/18 | Wechsler mit Verzögerungsbogen wie die übrigen verzögerten Kontakte | contact |
| `wechsler-rueckfall` | Wechsler rückfallverzögert | Kontakte | K | 15/16/18 | dasselbe, Bogen in Gegenrichtung | contact |
| `wischer` | Wischkontakt | Kontakte | K | 13/14 | Schliesser, Schaltstück mit kurzem Haken (schliesst nur kurz beim Ansprechen) | contact |
| `thermokontakt-oe` | Thermokontakt Öffner | Kontakte | F | 95/96 | Öffner mit thermischer Betätigung (Bimetall-Haken) an der Wirklinie | contact |
| `druckschalter-s` | Druckschalter | Sensoren | B | 13/14 | Schliesser, Betätigung «p» im Kästchen | – |
| `temperaturschalter-s` | Temperaturschalter | Sensoren | B | 13/14 | Schliesser, Betätigung «θ» im Kästchen | – |
| `schwimmerschalter-s` | Schwimmerschalter | Sensoren | B | 13/14 | Schliesser, Schwimmer (Kreis auf Linie) | – |
| `stroemungsschalter-s` | Strömungsschalter | Sensoren | B | 13/14 | Schliesser, Pfeil im Kästchen | – |

- Verzögerte Wechsler 15/16/18 wie die bestehenden verzögerten Kontakte (17/18, 25/26), nicht 11/12/14.
- Die Sensorschalter gibt es vorerst nur als Schliesser; Öffner bei Bedarf in einem späteren Paket.
- Kontakte mit Funktion `contact` erscheinen im Kontaktspiegel ihres Geräts wie die bestehenden.
- Kennbuchstaben nach IEC 81346-2:2019 (F-03, Entscheid 02.12.2026); Sensorschalter B (Erfassen), Thermokontakt F
  (Schutz), Kontakte K wie die bestehenden. Nach Kenntnis gesetzt, ungeprüft.

## Ansätze

1. **Neue Symbole in `library.ts` mit den Hilfsfunktionen aus Paket 1 und 2** (gewählt).
2. Ein Symbol mit Option «voreilend/nacheilend»: bräuchte Schemaänderung, nicht nötig.

## Vorgaben

- Kompakter Look, Anschlüsse ±5 mm, `pathX: 0`, Version 1, `review: 'unverified'`.
- Je Symbol Test auf Gruppe, Buchstabe, Anschlüsse, Funktion und Kennzeichenlage.
- Arbeit im eigenen Worktree `voltaro-symbole` auf Zweig `symbole` (ab `4cc808a`), weil im Hauptordner eine andere
  Sitzung arbeitet.
- Doku (Anzahl Symbole) und PLAN §13 nachführen.

## Korrekturen nach den Schulunterlagen (02.12.2026, freigegeben)

- Taster: Betätigung «E» (Drücken) statt ⊢; Version +1.
- Thermokontakt mit Haken entfällt. Dafür Überlastrelais-Kontakt Öffner 95/96 und Schliesser 97/98: Rechteckhöcker
  durchgezogen am Schaltstück (TBZ-Schema).
- Druck-, Temperatur-, Strömungsschalter heissen Wächter und tragen «p>», «ϑ>», «v>» im Kästchen.
- Schwimmerschalter nach TBZ: kleiner Kreis kurz am Schaltstück, ohne Wirklinie; Schliesser und Öffner.
- Neu: Näherungsschalter (Raute mit Strich), magnetisch (Balken davor), Remanenzrelais (Zusatzfeld mit Schrägstrich).
- Dreh- und Schlüsselschalter bzw. -taster zusätzlich mit Wechselkontakt 11/12/14 (`*-w`), Auftraggeber 02.12.2026.
- Dreh- und Schlüsselbetätigung als Wahlschalter mit Mittelstellung «1-0-2» und «Hand-0-Auto», rastend und tastend (8 Symbole), nach S2 im TBZ-Schema (Korrektur des Auftraggebers: Kontakt von oben): Zuleitung 11 oben, Schaltstück in Stellung 0 frei, Festkontakt 12 links (Stellung 1/H) und 14 rechts (Stellung 2/A), Stellungsanzeige «\ ↓ /» auf der Wirklinie. Anschlussnummern eigener Vorschlag.
