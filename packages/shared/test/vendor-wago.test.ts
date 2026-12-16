import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { PLUGGED, brandedFront, steppedFront } from './rebuilt';

const schematic = () => S.WAGO_LIBRARY.filter((s) => s.id.startsWith('wago:'));
const fronts = () => S.WAGO_LIBRARY.filter((s) => s.id.startsWith('wago-view:'));
const find = (slug: string) => S.WAGO_LIBRARY.find((s) => s.id === `wago:${slug}`)!;
const front = (slug: string) => S.WAGO_LIBRARY.find((s) => s.id === `wago-view:${slug}`)!;
const pins = (slug: string) => find(slug).pins.map((p) => p.name);
const points = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts : g.t === 'text' ? [g.at] : [[g.c[0] - g.r, g.c[1] - g.r], [g.c[0] + g.r, g.c[1] + g.r]]));
/** Anschluss eines Ausgangs (`4 DO 1`, `AO 2`). */
const output = (name: string) => /(^| )[DA]O( |$)/.test(name);
const corner = (s: S.SymbolDef) => { const body = s.geometry[0]!; if (body.t !== 'line') throw new Error(s.id); return body.pts[2]!; };

describe('WAGO 750', () => {
  it('liefert gültige, ungeprüfte Symbole und zu jedem die Front', () => {
    expect(fronts().map((s) => [s.id.split(':')[1], s.name])).toEqual(schematic().map((s) => [s.id.split(':')[1], s.name]));
    expect(new Set(S.WAGO_LIBRARY.map((s) => s.id)).size).toBe(S.WAGO_LIBRARY.length);
    expect(new Set(schematic().map((s) => s.name)).size).toBe(schematic().length);
    for (const s of S.WAGO_LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      // Schemasymbole Version 5 (Beschriftung in Zeilen, Stecker als ein Anschluss), Eingangsmodule Version 6 (Anschlüsse oben), Fronten unverändert Version 1.
      expect([s.review, s.version, s.letter], s.id).toEqual(['unverified', s.id.startsWith('wago-view:') ? (steppedFront(s.id) ? 6 : brandedFront(s.id) ? 5 : 1) : s.pins.length && /^WAGO [DA]I$/.test(s.category) && !s.pins.some((p) => output(p.name)) ? 6 : 5, 'K']);
      expect(s.name, s.id).toMatch(/^WAGO 75[03]-\d/);
      expect(s.source, s.id).toMatch(/^(Datenblatt WAGO d07[53]\w+|Handbuch WAGO m0750\w+)_0de\.pdf, abgerufen 01\.12\.2026: .*nicht gegengeprüft$/);
    }
    expect(find('750-1405').source).toContain('d07501405_00000000_0de.pdf');
    expect(find('753-646').source).toContain('d07530646_00000000_0de.pdf');
    expect(S.VENDOR_LIBRARIES.wago).toBe(S.WAGO_LIBRARY);
  });
  it('zählt je Kategorie', () => {
    const count: Record<string, number> = {};
    for (const s of schematic()) count[s.category] = (count[s.category] ?? 0) + 1;
    expect(count).toEqual({ 'WAGO PFC': 21, 'WAGO KNX': 3, 'WAGO DI': 46, 'WAGO DO': 37, 'WAGO AI': 47, 'WAGO AO': 15, 'WAGO Endmodule': 4 });
  });
  it('hat Anschlüsse im Raster und mit eindeutiger Kennung', () => {
    for (const s of schematic()) {
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      expect(new Set(s.pins.map((p) => `${p.x},${p.y}`)).size, s.id).toBe(s.pins.length);
      expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
    }
  });
  it('legt bei reinen Eingangsmodulen alle Anschlüsse oben an, bei Ausgangsmodulen unten (Auftraggeber, 13.12.2026)', () => {
    const dirs = (s: S.SymbolDef) => [...new Set(s.pins.map((p) => p.dir))];
    const mixed: string[] = [];
    for (const s of schematic().filter((x) => /^WAGO [DA]I$/.test(x.category))) {
      if (s.pins.some((p) => output(p.name))) { mixed.push(s.id); continue; }
      expect(dirs(s), s.id).toEqual(['up']);
      expect(s.pins.every((p) => p.y === -1000), s.id).toBe(true);
    }
    // Der Zähler hat Ein- und Ausgänge und bleibt, wie er war.
    expect(mixed).toEqual(['wago:750-404']);
    for (const s of schematic().filter((x) => /^WAGO [DA]O$/.test(x.category) || mixed.includes(x.id))) expect(dirs(s), s.id).toEqual(['down']);
    // Speisung, Erde und Schirm eines Eingangsmoduls liegen mit oben; die Reihenfolge bleibt.
    expect(find('750-400').pins.map((p) => [p.name, p.dir])).toEqual(['1 DI 1', '2 24 V', '3 0 V', '4 Erde', '5 DI 2', '6 24 V', '7 0 V', '8 Erde'].map((n) => [n, 'up']));
    expect(dirs(find('750-1400'))).toEqual(['up']);
    expect(dirs(find('750-1500'))).toEqual(['down']);
    expect(dirs(find('750-1506'))).toEqual(['down']);
    expect(dirs(find('750-493'))).toEqual(['up']);
  });
  it('gibt Digitalmodule wieder', () => {
    expect(pins('750-400')).toEqual(['1 DI 1', '2 24 V', '3 0 V', '4 Erde', '5 DI 2', '6 24 V', '7 0 V', '8 Erde']);
    expect(pins('750-430')).toEqual(['1 DI 1', '2 DI 3', '3 DI 5', '4 DI 7', '5 DI 2', '6 DI 4', '7 DI 6', '8 DI 8']);
    expect(pins('750-1405')).toEqual(Array.from({ length: 16 }, (_, i) => `${i + 1} DI ${i + 1}`));
    expect(pins('750-1415').slice(6, 10)).toEqual(['7 DI 7', '8 DI 8', '9 24 V', '10 24 V']);
    expect(pins('750-1400')).toEqual(['Stecker 1–20', '21 24 V', '22 0 V']);
    expect(pins('750-514')).toEqual(['14', '11', '12', 'Erde', '24', '21', '22', 'Erde']);
    expect(pins('750-523')).toEqual(['1 DO', '2 DO', '3 L', '4 L']);
    expect(pins('750-535')).toEqual(['DO 1', '0 V', 'DO 2', '0 V']);
    expect(pins('750-435')).toEqual(['DI', 'UV']);
  });
  it('gibt Analogmodule wieder und lässt unbezeichnete Klemmen weg', () => {
    expect(pins('750-467')).toEqual(['1 AI 1', '3 Masse', '4 Schirm', '5 AI 2', '7 Masse', '8 Schirm']);
    expect(pins('750-482-000-001')).toEqual(['1 +HART 1', '3 -HART 1', '4 Schirm', '5 +HART 2', '7 -HART 2', '8 Schirm']);
    expect(pins('750-455')).not.toEqual(pins('750-455-020-000'));
    expect(pins('750-564').slice(0, 3)).toEqual(['1 +AO 1', '2 +S 1', '3 +AO 2']);
  });
  it('gibt Controller, KNX und Endmodule wieder', () => {
    const feed = ['1 24 V', '2 +', '3 -', '4 Erde', '5 0 V', '6 +', '7 -', '8 Erde'];
    expect(pins('750-8101')).toEqual(['X1 ETH', 'X2 ETH', ...feed]);
    expect(pins('750-8100')).toEqual(['X1 ETH', 'X2 ETH', '1 24 V', '2 0 V']);
    expect(pins('750-8203')).toEqual(['X1 ETH', 'X2 ETH', 'X4 CAN', ...feed]);
    expect(pins('750-8210').slice(0, 4)).toEqual(['X1 ETH', 'X2 ETH', 'X11 ETH', 'X12 ETH']);
    expect(pins('750-8302')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS485', ...feed]);
    expect(pins('753-646')).toEqual(['2 Prog', '3 +KNX', '4 -KNX', '6 Prog', '7 +KNX', '8 -KNX']);
    expect(pins('750-600')).toEqual([]);
    expect(pins('750-600-000-001')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(pins('750-627')).toEqual(['RJ-45']);
  });
  it('fasst jeden Stecker der Controller zu einem Anschluss zusammen (Auftraggeber, 10.12.2026)', () => {
    const feed = ['1 24 V', '2 +', '3 -', '4 Erde', '5 0 V', '6 +', '7 -', '8 Erde'];
    // Ein Stecker ist ein Anschluss wie die Netzwerkbuchse, nicht jeder Kontakt einzeln; Reihenfolge nach Steckernummer.
    expect(pins('750-8212')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', ...feed]);
    expect(pins('750-8102')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', ...feed]);
    expect(pins('750-8204')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', 'X4 CAN', ...feed]);
    expect(pins('750-8206')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', 'X4 CAN', 'X5 DP', ...feed]);
    expect(pins('750-8207')).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', 'ANT', ...feed]);
    expect(pins('750-8215')).toEqual(['X1 ETH', 'X2 ETH', 'X11 ETH', 'X12 ETH', 'X4 CAN', 'X6 USB', ...feed]);
    // Kein einzelner Kontakt (`X3.2 RxD`) und kein Schirm eines Steckers mehr.
    const names = schematic().flatMap((s) => s.pins.map((p) => p.name));
    expect(names.filter((n) => /^X\d+\.\d|^X\d+ Schirm$/.test(n))).toEqual([]);
    // CAN und PROFIBUS heissen wie an der Front; der serielle Stecker ist dort `X3 RS`, im Schema ausgeschrieben.
    for (const slug of PLUGGED) {
      const texts = front(slug).geometry.flatMap((g) => (g.t === 'text' ? [g.text] : []));
      for (const n of pins(slug).filter((p) => /^X[345] /.test(p))) expect(texts, `${slug} ${n}`).toContain(n.replace(/^X3 .*/, 'X3 RS'));
      expect(find(slug).source, slug).toContain('Stecker als ein Anschluss');
      expect(find(slug).source, slug).not.toContain('Kontaktnamen eigen');
    }
    expect(schematic().filter((s) => s.source.includes('Stecker als ein Anschluss, Steckernamen eigen')).map((s) => s.id.split(':')[1])).toEqual(PLUGGED);
  });
  it('zeichnet bei den PFC-Controllern eine senkrechte Linie an der Kante des zurückliegenden Streifens mit Steckern und Buchsen (Auftraggeber, 15.12.2026)', () => {
    const vertical = (s: S.SymbolDef) => s.geometry.filter((g) => g.t === 'line' && !g.closed && g.pts.length === 2 && g.pts[0]![0] === g.pts[1]![0] && g.pts[0]![1] === 0 && g.pts[1]![1] === 10_000);
    const controllers = fronts().filter((s) => steppedFront(s.id));
    expect(controllers.map((s) => s.id.split(':')[1])).toEqual(schematic().filter((s) => s.category === 'WAGO PFC').map((s) => s.id.split(':')[1]));
    for (const s of controllers) {
      expect(vertical(s), s.id).toHaveLength(1);
      // Die Linie liegt rechts der Stecker und Buchsen und links der Anzeigen, nie auf einer Beschriftung.
      const [line] = vertical(s) as Extract<S.SymbolShape, { t: 'line' }>[];
      const x = line!.pts[0]![0];
      const ports = s.geometry.filter((g) => g.t === 'text' && /^X\d+|^ETH/.test(g.text));
      expect(ports.length, s.id).toBeGreaterThan(0);
      for (const t of ports) if (t.t === 'text') expect(t.at[0] + S.textWidth(t.text, t.size) / 2, `${s.id} ${t.text}`).toBeLessThan(x);
    }
    // Module, Koppler und Endklemmen haben keine.
    for (const s of fronts().filter((x) => !steppedFront(x.id))) expect(vertical(s), s.id).toHaveLength(0);
  });
  it('trägt auf den Fronten der Controller und Koppler das WAGO-Logo in Grün, auf den übrigen Modulen keines (Auftraggeber, 15.12.2026)', () => {
    const logo = (s: S.SymbolDef) => s.geometry.filter((g) => g.t === 'line' && g.fill && g.color === '#008000');
    for (const s of fronts()) {
      if (!brandedFront(s.id)) { expect(logo(s), s.id).toHaveLength(0); continue; }
      expect(logo(s), s.id).toHaveLength(4);
      // Es liegt in der Front, ohne Anzeigen, Schalter oder Beschriftungen zu berühren.
      const [w] = [(s.geometry[0] as Extract<S.SymbolShape, { t: 'line' }>).pts[2]![0]];
      for (const g of logo(s)) if (g.t === 'line') for (const [x, y] of g.pts) { expect(x, s.id).toBeGreaterThan(0); expect(x, s.id).toBeLessThan(w); expect(y, s.id).toBeGreaterThan(4000); expect(y, s.id).toBeLessThan(7500); }
    }
    // Die Einspeiseklemmen sind eingefärbt: 24 V und «+» rot, 0 V und «-» blau, Erde gelb, Beschriftungsfeld orange. ECO hat nur die kleine Einspeisung im Streifen.
    const colours = (s: S.SymbolDef) => new Set(s.geometry.flatMap((g) => (g.t === 'line' && g.fill && g.color && g.color !== '#008000' && g.color !== '#ffffff' ? [g.color] : [])));
    for (const s of fronts().filter((x) => brandedFront(x.id) && !/-81[01]0$/.test(x.id))) expect(['#d8352a', '#2f6fd0', '#f0902a'].filter((c) => !colours(s).has(c)), s.id).toEqual([]);
    for (const s of fronts().filter((x) => !brandedFront(x.id))) expect(colours(s).size, s.id).toBe(0);
    // Anzeigen je Typ nach den Handbüchern.
    const names = (slug: string) => front(slug).geometry.flatMap((g) => (g.t === 'text' ? [g.text] : []));
    expect(['U7', 'CAN', 'BF', 'USR', 'µSD', 'IP-Adresse'].map((n) => names('750-8202').includes(n))).toEqual([true, false, false, false, false, false]);
    for (const [slug, has] of [['750-8203', 'CAN'], ['750-8206', 'BF'], ['750-8207', 'NET'], ['750-8217', 'WDS'], ['750-8101', 'IP-Adresse'], ['750-8102', 'USR'], ['750-8212', 'U7'], ['750-8215', 'X6 USB']] as const) expect(names(slug), slug).toContain(has);
    expect(names('750-8102')).not.toContain('IP-Adresse');
    expect(names('750-8212')).not.toContain('BT');
    expect(fronts().filter((s) => brandedFront(s.id))).toHaveLength(23);
  });
  it('zeichnet Fronten ohne Anschlüsse, bündig im Raster und 100 mm hoch', () => {
    for (const s of fronts()) {
      expect([s.pins.length, S.symbolFunction(s)], s.id).toEqual([0, 'view']);
      const [w, h] = corner(s);
      expect([h, w % S.GRID], s.id).toEqual([10_000, 0]);
      expect(points(s).every(([x, y]) => x! >= 0 && x! <= w && y! >= 0 && y! <= h), s.id).toBe(true);
      for (const t of s.geometry) if (t.t === 'text') {
        expect(t.size, `${s.id} ${t.text}`).toBeGreaterThanOrEqual(80);
        // Der Text liegt ganz in der Front, gleich wie er verankert ist oder ob er steht.
        const length = S.textWidth(t.text, t.size), from = t.anchor === 'middle' ? -length / 2 : t.anchor === 'end' ? -length : 0;
        const [lo, hi] = t.vertical ? [t.at[1] - from - length, t.at[1] - from] : [t.at[0] + from, t.at[0] + from + length];
        expect(lo >= -1 && hi <= (t.vertical ? h : w) + 1, `${s.id} ${t.text}`).toBe(true);
      }
    }
    expect(['750-430', '750-439', '750-628', '750-8202', '750-8206'].map((n) => corner(front(n))[0])).toEqual([1250, 2500, 2500, 7750, 11_250]);
  });
});
