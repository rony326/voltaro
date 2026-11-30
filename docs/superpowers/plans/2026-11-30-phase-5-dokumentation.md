# Phase 5: Dokumentation, Listen, Legenden, PDF

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 7, 8, 13. **Ausführung:** inline, TDD für `shared` und Server.

**Ziel:** Ein einzelner Schrank ergibt ein eigenständig verständliches PDF.

**Globale Vorgaben:** eigenes Schriftfeld in Anlehnung an DIN EN ISO 7200 (keine Hausvorlage), Logo austauschbar, normales PDF. Blattnummern je Schrankdokumentation; Seitennummern der Stromlaufpläne bleiben.

| # | Aufgabe | Nachweis |
|---|---|---|
| 1 | Betriebsmitteldaten (Beschriftung, Typ, Verwendungszweck, Hersteller, Artikelnummer), Dateiversion 5 | gleichzeitiges Setzen ohne Verlust, Version 4 lesbar |
| 2 | Projektfelder, Logo, Schriftfeldvorlage, Revisionen | Prüfung von Logo und Vorlage |
| 3 | Tabellenblätter mit Umbruch, Deckblatt, Inhaltsverzeichnis, Stück- und Kabelliste, Legenden | Reihenfolge, Nummerierung, kein Überlauf |
| 4 | PDF im Worker: Auswahl, anklickbare Verweise, Lesezeichen, Logo, S/W, Kontrollmass | pdf.js: Seiten, Links, Text; Schrank allein vollständig |
| 5 | Oberfläche: Export, Projektdaten, Legenden, Listen, Felder am Betriebsmittel | Playwright |

**Besonders zu prüfen:** defekte Bilddatei als Logo · sehr langer Verwendungszweck · Verweis auf nicht exportierte Seite · leerer Schrank · Export bei 2000 Seiten.
