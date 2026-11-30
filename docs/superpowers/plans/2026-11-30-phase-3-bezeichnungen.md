# Phase 3: Bezeichnungen und Referenzen

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 5.3, 6.1, 7, 13 (Antworten zu Nummerierung und Querverweisen). **Ausführung:** inline, TDD für `shared` und Server.

**Ziel:** Umbenennen aktualisiert alle Verweise; ein offline entstandener Konflikt wird sichtbar.

**Globale Vorgaben:** wie Phase 1 und 2. Standardschema `-{page}{letter}{path}`, Zusatz `.1`, `.2`. Verweise `4.3`, `+S2/4.3`, `=A2+S2/4.3`. Fixierte Werte ändert keine Automatik. Dateiformat Version 3 samt Testdatei der Version 2.

| # | Aufgabe | Dateien in `packages/` | Nachweis |
|---|---|---|---|
| 1 | Nummerierungsschema, Subnummern, Neunummerieren mit Vorschau | `shared/src/naming.ts` | Format, Zusatz, fixierte bleiben |
| 2 | Potenziale, Referenzen, Anschlussbezeichnungen, Seitenauszug, Verweistexte, Kontaktspiegel, Prüfungen | `shared/src/refs.ts` | Verweise über Schränke, Umbenennen, Konflikte |
| 3 | Tabellenzeilen, CSV mit Formelschutz | `shared/src/table.ts` | Rundlauf |
| 4 | Abgeleitetes Dokument auf dem Server, PDF mit Verweisen | `server/src` | nur lesbar, nachgeführt, Neuaufbau |
| 5 | Eigenschaften, Zielwahl per Suche und Klick, Sprung, Tabellen, Neunummerieren | `client/src` | Playwright |

**Nicht in Phase 3:** Klemmenleisten und Kabel (Phase 4), anklickbare Verweise im PDF (Phase 5), automatische Adernummern.

**Besonders zu prüfen:** Verweisziel gelöscht · gleichzeitig zwei Ziele gesetzt · zwei widersprüchliche Potenziale in einem Netz · Seite verschoben · CSV mit Formelzeichen.
