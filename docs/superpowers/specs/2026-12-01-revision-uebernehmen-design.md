# Entwurf: Revision aus dem Verlauf in die Revisionstabelle übernehmen

Stand 01.12.2026, vom Auftraggeber freigegeben («passt»).

## Ziel

Einträge aus «Stände und Freigabe» (Revisionen und Versionsstände) lassen sich mit einem Knopf als Zeile in die Revisionstabelle der Projektdaten übernehmen, die auf Deckblatt und Schriftfeld steht. Bei einer Freigabe schreibt der Server die Zeile schon selbst; es fehlen ältere Revisionen und Versionsstände.

Nicht Teil davon: Zeilen aus dem Änderungsprotokoll, Wiederherstellen alter Stände, Änderung der Freigabe.

## Verhalten

- Jeder Eintrag in «Revisionen» und «Versionsstände» erhält für Bearbeiter und Admin den Knopf «In Revisionsliste übernehmen».
- Die Zeile liegt unter dem Schlüssel `rev:<Kennung des Stands>`, derselben Form, die der Server bei der Freigabe schreibt. Der Knopf ist damit nicht doppelt wirksam: Existiert die Zeile, steht «bereits übernommen» und der Knopf ist gesperrt.
- Inhalt: Index = Bezeichnung des Stands, Datum = Datum des Eintrags (bei freigegebenen Revisionen das der Freigabe, sonst das der Erstellung; Format wie bei der Freigabe), Text = Notiz, Name = Ersteller. Eine Revision gilt für ihren Schrank, ein Versionsstand für das ganze Projekt.
- Die Zeile lässt sich danach in den Projektdaten wie jede andere bearbeiten oder löschen. Gelöschte Zeilen gelten als nicht übernommen; der Knopf legt sie wieder an.
- Leser sehen den Knopf nicht. Es entsteht keine neue Serverroute; die Zeile wird im Strukturdokument gespeichert.
- Leere Notiz: Text «–» ist nicht nötig; der Text bleibt leer, und die Zeile ist trotzdem gültig (der Eingabewert in den Projektdaten verlangt Text, die Übernahme nicht).

## Ansätze

Zeile im Client schreiben (gewählt) gegenüber neuer Serverroute: kein Rechte- und Routenaufwand, dieselben Rechte wie beim Bearbeiten der Projektdaten, gleiche Schlüsselform wie die Freigabe.
