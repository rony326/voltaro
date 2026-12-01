# DMX4ALL: Entwurf

Freigegeben vom Auftraggeber am 01.12.2026.

**Ziel:** Bibliothek «DMX4ALL» mit 72 Symbolen, eines je Produkt, aus 64 bereitgestellten Handbüchern (www.dmx4all.de, abgerufen am 30.11.2026). Alle `unverified`, Version 1. Muster: `vendor-power.ts`.

**Nicht enthalten:** Kanalzuordnung (kommt mit Loxone), ausgelaufene Produkte ohne Unterlagen, Waveshare, LOGO!, Logos.

**Weg:** ein Symbol je Produkt (gewählt), weil Stückliste und Suche den Symbolnamen zeigen. Je Handbuch oder je Klemmenbild wäre kürzer, der Typ müsste aber von Hand erfasst werden.

**Kategorien:** DMX4ALL LED-Dimmer, Pixel, Relais und Analog, Schnittstellen, Splitter und Merger, Player und Zubehör. Kennbuchstabe K, DCF77 Sensor B. Kennung `dmx4all:<produkt>` nach `Zuordnung.txt`.

**Anschlüsse**

- Namen wie im Anschlussbild, dazu Steckbuchsen (`Ethernet`, `USB`). Unbeschriftete Klemmen entfallen.
- Liegen DMX IN und DMX OUT an denselben Klemmen, gibt es sie einmal (F-18 lässt zwei Leiter zu). Mehrere Klemmengruppen erhalten Vorsätze (`IN DMX+`, `OUT1 DMX+`); das sind eigene Namen.
- Relaisklemmen ohne eigene Namen heissen `1.1`, `1.2`; auch das sind eigene Namen. Die Quelle vermerkt eigene Namen.
- PixxSplitter DR8: Das zugeordnete Handbuch (X9HR) nennt ihn nicht; ohne Anschlüsse.

**Eingriffe:** neu `packages/shared/src/vendor-dmx4all.ts` mit Test; kleinste Änderungen in `vendor.ts`, `texts.ts`, `Palette.tsx`, Handbuch, README, `PLAN.md`.
