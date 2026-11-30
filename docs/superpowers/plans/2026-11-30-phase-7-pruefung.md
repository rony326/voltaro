# Phase 7: Prüfung und Freigabe

**Goal:** Kommentare, Versionsstände, Revisionen mit Freigabe und Sperre, Vergleich, Wiederherstellen, OIDC (authentik).

**Spec:** PLAN.md, Abschnitte 5.5, 6.4, 6.5, 10, 12; Antworten F-12 und F-17 in Abschnitt 13.

## Entscheide

- Tabellen `snapshot` (Versionsstand und Revision, Inhalt als Projektdatei samt SHA-256), `location_lock`, `comment`. Ein Trigger verbietet `update` und `delete` auf freigegebenen Zeilen. Die Sperre liegt getrennt, damit die Revision nie angefasst wird.
- Ablauf: Bearbeiter reicht ein (Index, Änderungstext). Prüfer oder Admin gibt frei oder weist zurück. Freigabe nur, wenn Seiten und Betriebsmittel des Schranks seit dem Einreichen unverändert sind. Bearbeiter oder Admin eröffnet eine neue Revision und hebt so die Sperre auf.
- Gesperrt sind am WebSocket das Schrankdokument, die Seiten der freigegebenen Revision und alle Seiten, die dem Schrank zugeordnet sind. Das Strukturdokument bleibt beschreibbar (6.5); Abweichungen zeigt der Vergleich.
- Der Server veröffentlicht die Sperren im nur lesbaren abgeleiteten Dokument (`locks`), damit sie live und offline gelten.
- Kommentare über REST; Benachrichtigung als Stateless-Nachricht am Strukturdokument. Offline verfasste warten lokal.
- Vergleich im Worker: strukturell je Objekt, grafisch je Seite (entfernte und neue Formen).
- Wiederherstellen schreibt den alten Stand als neue Änderung; vorher entsteht selbsttätig ein Versionsstand. Gesperrte Schränke bleiben unberührt.
- OIDC: `openid-client` (MIT), Code-Fluss mit PKCE, State und Nonce. Verknüpfung beim ersten Mal über die bestätigte E-Mail-Adresse, danach über `iss` und `sub`. Keine Konten und keine Rollen aus dem Anbieter.

## Aufgaben

1. `shared/review.ts`: Inhalt eines Schranks für den Prüfsummenvergleich, nächster Index. `shared/compare.ts`: Vergleich. `shared/restore.ts`: Wiederherstellen. Tests.
2. Server: Migration 003, Kommentare (Rollentests).
3. Server: Versionsstände, Revisionen, Freigabe, Sperre am WebSocket, Trigger. Abnahmetest: freigegebene Revision unveränderlich, auch mit manipuliertem Client.
4. Server: Vergleich, Wiederherstellen.
5. Server: OIDC mit Testanbieter.
6. Client: Sperren (Befehlsschutz, Nur-Lesen-Ansicht), Dialog «Prüfung», Vergleichsansicht, Kommentare, OIDC-Knopf. Playwright.
7. Doku, `.env.example`, Compose, Plan-Stand.

## Review Focus

- Änderung, die während der Freigabe eintrifft, darf weder in der Revision fehlen und zugleich im Schrank stehen.
- Seite wird im Strukturdokument einem anderen Schrank zugeordnet: bleibt gesperrt.
- Offline-Änderung an einem inzwischen freigegebenen Schrank: wird abgelehnt und angezeigt.
- OIDC: unbestätigte E-Mail, fremder `sub`, gesperrtes Konto, falscher State werden abgewiesen.
