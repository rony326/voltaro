# QR-Link: Lesender PDF-Zugriff ohne Anmeldung (Entwurf)

## Zweck
Wer vor Ort einen QR-Code im Verteiler scannt, bekommt das PDF der neuesten freigegebenen Revision dieses Schranks. Nur lesend, Herunterladen über den Browser. Kein Konto nötig.

## Ziele
- Ein Link je Schrank, bleibt stabil und zeigt immer die neueste Freigabe (gedruckter Code veraltet nicht).
- QR-Code auf dem Deckblatt der Schrankdokumentation, solange ein Link besteht (abschalten = Link widerrufen; kein eigener Schalter).

## Nicht-Ziele
- Keine Lese-Seite, keine Projektübersicht, kein Link auf Entwürfe, Versionsstände oder den Editor.
- Kein Link für das ganze Projekt.

## Ansatz (am 02.12.2026 gewählt: A, direkt das PDF)
Verworfen: B (kleine Lese-Seite mit Revisionsstand; mehr Aufwand), C (Projektlink; legt zu viel offen).

## Sicherheit (Sicherheitsfrage für PLAN §13)
- Token: 32 Zufallsbytes, Base64url, in der Datenbank gespeichert (Änderung gegenüber dem ersten Entwurf: nur ein Hash geht nicht, weil der Server den Link beim Freigeben ins Deckblatt drucken und Berechtigten erneut anzeigen muss). Das ist kein neues Risiko: dieselbe Datenbank enthält die freigegebenen PDFs selbst. Das Token erscheint nie in Protokollen und nur Bearbeitern und Admins in der Oberfläche.
- Der Link liefert ausschliesslich das gespeicherte PDF der neuesten freigegebenen Revision des einen Schranks. Kein Pfad führt in Dokumente, Sync oder andere Routen.
- Unbekannt, widerrufen, ersetzt oder noch keine Freigabe: dieselbe neutrale Antwort (404), damit man nichts erraten oder unterscheiden kann.
- Eigene Begrenzung der Abrufe je IP und Minute; Antwort mit `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Content-Disposition` mit Schrank und Revision.
- Ausstellen, Neu ausstellen, Widerrufen: Bearbeiter und Admin des Projekts, serverseitig geprüft, im Sicherheitsprotokoll vermerkt. Prüfer und Leser nicht.
- Neu ausstellen entwertet den alten Link; bereits gedruckte Codes funktionieren dann nicht mehr (Hinweis vor der Bestätigung).
- Zugriffe werden gezählt (letzter Abruf), nicht personenbezogen protokolliert.

## Umsetzung
- Tabelle `share_link` (location_id, project_id, token (Klartext), created_by, created_at, revoked_at, last_used_at), Migration, Eintrag in `deploy/restore.sh` (Zählung).
- Route `GET /s/:token` (öffentlich, ausserhalb von `/api`), Verwaltung unter `/api/projects/:id/locations/:locationId/share-link` (POST, DELETE, GET Status). Alle Routen in `server/test/matrix.test.ts`, Rollentests inkl. «ohne Anmeldung nur `/s`».
- Client: im Freigabebereich des Schranks Knopf «Link für Vor-Ort-Ansicht» (Ausstellen, Kopieren, QR anzeigen, Widerrufen).
- QR-Code: kleine MIT-Bibliothek, vorher in `PLAN.md` ergänzen; Module als Vektorfläche auf dem Deckblatt (`documentation.ts`, Option `qr`). Texte zentral in `shared`.
- PDF der Freigabe wird bereits gespeichert; das Deckblatt enthält den QR nur, wenn beim Erzeugen ein Link besteht (Link vor der Freigabe ausstellen).

## Dem Bauenden überlassen
Name der QR-Bibliothek, Fehlerkorrekturstufe, Grösse des Codes auf dem Deckblatt (Vorschlag ≥ 25 mm), genaue Meldungstexte.
