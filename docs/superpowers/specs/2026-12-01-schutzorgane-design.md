# Entwurf: Schutzorgane und Ausführungen in der Symbolauswahl

Stand 01.12.2026, vom Auftraggeber freigegeben. [A] = Auftraggeber, [V] = Vorschlag.

## Ziel

Fehlende Schutzorgane ergänzen und die Auswahl kürzen: ein Eintrag je Bauteil, die Ausführung über Knöpfe. [A]

## Neue Symbole

Grundbibliothek, Gruppe «Schutzorgane», Kennbuchstabe F, selbst gezeichnet, `unverified`.

| Kennung | Name | Anschlüsse | Kenndaten wie |
|---|---|---|---|
| `ls-1p-nt` | Leitungsschutzschalter 1-polig mit Neutralleitertrenner | 1/2, N/N2 | `ls-1p` |
| `ls-3p-nt` | Leitungsschutzschalter 3-polig mit Neutralleitertrenner | 1/2, 3/4, 5/6, N/N2 | `ls-3p` |
| `ls-3x1p` | Sicherungsgruppe 3 × LS 1-polig | 1/2, 3/4, 5/6 | `ls-1p` |
| `fi-2p` | FI-Schutzschalter 2-polig | 1/2, N/N2 | `fi-4p` |
| `fils-4p` | FI/LS-Schalter 4-polig | 1/2, 3/4, 5/6, N/N2 | `fils-2p` |

- Neutralleitertrenner: von Hand geschaltet, darum ohne gestrichelte Verbindung zu den Polen. [A]
- Sicherungsgruppe: ein Betriebsmittel aus drei LS nebeneinander, ein Kennzeichen, eine Charakteristik, ohne Schaltverbindung. [A] Anschlussnummern 1 bis 6. [V]
- Anschlüsse des Neutralleiters heissen N und N2. [A]
- Durchleitung der Farbe je Pol in `pass-through.ts`, Kenndaten-Vorschläge in `ratings.ts`.
- Bestehende Symbole bleiben unverändert.

## Auswahl

| Bauteil | Ausführungen |
|---|---|
| Leitungsschutzschalter | 1P, 1P + N-Trenner, 3P, 3P + N-Trenner, 3 × 1P |
| FI-Schutzschalter | 2P, 4P |
| FI/LS-Schalter | 2P, 4P |
| Sicherung | 1P, 3P |
| Überspannungsableiter | 1P, 1P+N, 3P, 3P+N, je mit oder ohne Meldekontakt |

- Ein Klick auf das Bauteil nimmt die zuletzt gewählte Ausführung, sonst die erste; je Browser gemerkt. [V]
- Ein Bauteil belegt in Kacheln und Liste eine ganze Zeile. Suche und «Zuletzt verwendet» zeigen einzelne Symbole. [V]
- Überspannungsableiter: Umschalter «Meldekontakt». [V]

## Wege

1. **Tabelle in `shared`, getrennt von den Symbolen** (vorgeschlagen): kein neues Format, Kennungen und Pläne bleiben.
2. Feld «Variante» am Symbol: ändert Symbolformat und Symboleditor, kein Vorteil für die Auswahl.

## Nicht enthalten

LS mit mitschaltendem Neutralleiter; Umbau der Klemmenblöcke (eigener Entwurf); Wechsel der Ausführung an platzierten Symbolen.

## Prüfung

Je Symbol: Anschlüsse, Durchleitung, Kenndaten. Jede Kennung der Tabelle existiert, jedes Symbol steht höchstens einmal darin. Browser-Tests: Ausführung wählen, gemerkte Ausführung, Suche. Sichtprüfung der Zeichnungen am Bildschirm und im PDF.
