import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';

const ctx: S.CommandContext = { userId: 'anna', now: () => 1 };
const onGrid = (s: S.SymbolDef) => s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0);

describe('Legendenspalten', () => {
  it('nimmt eigene Spalten in gewählter Reihenfolge mit Titel und Breite', () => {
    const index = new Y.Doc(), loc = new Y.Doc(), page = new Y.Doc();
    S.initDoc(index);
    const plant = S.createPlant(index, ctx, { tag: '=A', name: '' }).id;
    const locationId = S.createLocation(index, ctx, { plantId: plant, tag: '+S', name: '' }).id;
    const pageId = S.createPage(index, ctx, { locationId, name: '' }).id;
    const f = S.insertFragment({ indexDoc: index, locationDoc: loc, pageDoc: page, locationId, pageId }, ctx, S.symbolFragment(S.LIBRARY[0]!), [5000, 5000]).ids[0]!;
    const deviceId = S.readPage(page).placements.get(f)!.deviceId!;
    S.setValue(loc, ctx, { kind: 'devices', id: deviceId, field: 'purpose' }, 'Licht');
    S.setValue(loc, ctx, { kind: 'devices', id: deviceId, field: 'busAddress' }, '1.1.5');
    S.setSetting(index, ctx, 'legend:x', { name: 'L', categories: ['Schutzorgane'], format: 'A4P', pageRef: false, columns: [
      { field: 'purpose', label: 'Raum', width: 60 }, { field: 'tag', label: 'Nr.', width: 20 }, { field: 'busAddress', label: 'Adresse', width: 20 }] });
    const project = S.resolveProject({ indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index), devices: new Map([...S.readDevices(loc)].map(([id, d]) => [id, { ...d, locationId }])), extracts: new Map([[pageId, S.extractPage(S.readPage(page))]]) });
    const table = S.legendTable({ projectName: '', indexDoc: index, project, symbols: S.readSymbols(index), pages: new Map() }, locationId, S.readLegends(index).find((l) => l.id === 'x')!);
    expect(table.columns).toEqual([{ label: 'Raum', width: 60 }, { label: 'Nr.', width: 20 }, { label: 'Adresse', width: 20 }]);
    expect(table.rows[0]!.cells).toEqual(['Licht', '-1F1', '1.1.5']);
    expect(table.devices).toEqual([deviceId]);
    expect(S.legendColumns(S.DEFAULT_LEGEND).map((c) => c.field)).toEqual(['tag', 'label', 'type', 'purpose']);
  });
});

describe('Gerätekasten und Herstellerbibliotheken', () => {
  it('erzeugt gültige Symbole mit eindeutigen Anschlüssen im Raster', () => {
    const box = S.deviceBox({ id: 'box:x', name: 'Ein sehr langer Gerätename', category: 'K', letter: 'K', top: ['L', 'N', 'N'], bottom: Array.from({ length: 30 }, (_, i) => `Ausgang ${i}`), left: ['A'], right: ['B', 'C'] });
    expect(S.symbolSchema.safeParse(box).error).toBeUndefined();
    expect(onGrid(box)).toBe(true);
    expect(new Set(box.pins.map((p) => p.id)).size).toBe(36);
    expect(new Set(box.pins.map((p) => `${p.x},${p.y}`)).size).toBe(36);
    expect(box.pins.filter((p) => p.name === 'N')).toHaveLength(2);
  });
  it('liefert nur ungeprüfte, gültige Herstellersymbole ohne Doppelte', () => {
    const all = [...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY];
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const s of all) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, onGrid(s), /geprüft/.test(s.source)], s.id).toEqual(['unverified', true, true]);
    }
    expect(S.KNX_LIBRARY.map((s) => s.name)).toEqual(['KNX Spannungsversorgung']);
    expect(S.LOXONE_LIBRARY.length).toBeGreaterThan(90);
  });
  it('gibt die Anschlüsse so wieder, wie die Datenblätter sie zeigen', () => {
    const pins = (slug: string) => S.LOXONE_LIBRARY.find((s) => s.id === `loxone:${slug}`)!.pins.map((p) => p.name);
    const link = ['+24V', 'GND', 'BU', 'WH'];
    const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
    const pairs = (n: number) => numbered('Q', n).flatMap((q) => [`${q}.1`, `${q}.2`]);
    expect(pins('relay-extension')).toEqual([...pairs(8), ...link, ...pairs(14).slice(16)]);
    expect(pins('miniserver')).toEqual(['+24V', 'GND', 'BU', 'WH', 'GN', 'WH', ...numbered('I', 8), ...numbered('AI', 4), 'LAN', ...pairs(8)]);
    expect(pins('dimmer-extension')).toEqual([...['1', '2', '3', '4'].flatMap((n) => ['L', 'N', 'N', `AQ${n}`]), '+24V', '+24V', 'GND', 'GND', 'BU', 'WH', '+24 out', ...numbered('I', 8), 'GND']);
    expect(pins('knx-extension')).toEqual(['KNX+', 'KNX-', ...link]);
    expect(pins('rs232-extension')).toEqual(['Rx', 'GND', 'Tx', ...link]);
    expect(pins('wallbox-11kw-tree')).toEqual(['PE', 'N', 'L1', 'L2', 'L3', '+24V', 'GND', 'GN', 'WH', 'A', 'B']);
    expect(pins('energy-meter-3-phase-tree')).toEqual(['L1', 'L2', 'L3', 'N', '+24V', 'GND', 'GN', 'WH', 'L1', 'L2', 'L3', 'N']);
    expect(pins('remote-air')).toEqual([]);
  });
  it('nennt je Gerät Datenblatt und Prüfstand und hebt die Version über die früheren Platzhalter', () => {
    for (const s of S.LOXONE_LIBRARY) {
      expect(s.source, s.id).toMatch(/^Datenblatt [\d, ]+/);
      expect(s.source, s.id).toMatch(/nicht gegengeprüft|ohne Anschlussangaben, ungeprüft/);
      expect(s.version, s.id).toBe(6);
      if (s.pins.length === 0) expect(s.source, s.id).toContain('ohne Anschlussangaben');
    }
    // Jede Artikelnummer gehört zu genau einem Symbol.
    const parts = S.LOXONE_LIBRARY.flatMap((s) => /^Datenblatt ([\d, ]+)/.exec(s.source)![1]!.trim().split(', '));
    expect(new Set(parts).size).toBe(parts.length);
  });
  it('dreht Anschlussnamen mit', () => {
    const box = S.deviceBox({ id: 'box:y', name: 'G', category: 'K', letter: 'K', top: ['L1'], left: ['A'] });
    const at = (rot: S.Rot) => S.placementShapes({ id: 'p', pos: [0, 0], rot, mirror: false, symbol: 'x', deviceId: null, locationId: null }, box, '').flatMap((s) => (s.t === 'text' && s.text !== 'G' ? [[s.text, s.vertical ?? false]] : []));
    // Im kompakten Look stehen alle Anschlussnamen waagrecht im Kasten.
    expect(at(0)).toEqual([['L1', false], ['A', false]]);
    expect(at(90)).toEqual([['L1', true], ['A', true]]);
  });
});

// Selbst geschrieben; stammt nicht aus der QElectroTech-Sammlung.
const element = (description: string, link = 'simple') => `<?xml version="1.0"?>
<definition type="element" width="20" height="60" hotspot_x="10" hotspot_y="30" version="0.9" link_type="${link}">
  <names><name lang="fr">Essai</name><name lang="de">Prüfling &amp; Co</name></names>
  <informations>Autorin: T. Test</informations>
  <description>${description}</description>
</definition>`;
const BODY = `<line x1="0" y1="-30" x2="0" y2="-10" style="line-style:normal;filling:none" end1="none" end2="none"/>
<rect x="-10" y="-10" width="20" height="20" style="line-style:dashed"/><circle x="-5" y="-5" diameter="10" style="filling:black"/>
<ellipse x="-8" y="-4" width="16" height="8"/><arc x="-10" y="10" width="20" height="20" start="0" angle="180"/>
<polygon x1="0" y1="10" x2="5" y2="15" x3="0" y3="20" closed="false"/><text x="12" y="0" text="K" font="Sans,9"/>
<dynamic_text x="-30" y="-5"><text>_</text><info_name>label</info_name></dynamic_text>
<terminal x="0" y="30" orientation="s" name="A2"/><terminal x="1" y="-30" orientation="n" name="A1"/>`;

describe('QElectroTech-Import', () => {
  it('übersetzt Formen, Anschlüsse, Namen und Herkunft in unser Format', () => {
    const { symbol, warnings } = S.importElmt(element(BODY, 'master'), '10_electric/relays/test.elmt', 'Elektro / Relais');
    expect(symbol).toMatchObject({ name: 'Prüfling & Co', category: 'Elektro / Relais', letter: 'K', license: 'CC-BY-3.0', author: 'Autorin: T. Test', review: 'unverified', source: 'QElectroTech: 10_electric/relays/test.elmt' });
    expect(S.symbolFunction(symbol)).toBe('coil');
    expect(symbol.pins.map((p) => [p.id, p.x, p.y, p.dir])).toEqual([['A1', 0, -750, 'up'], ['A2', 0, 750, 'down']]);
    expect(warnings).toContain('Anschlüsse wurden aufs Raster verschoben');
    expect(symbol.geometry.map((s) => s.t)).toEqual(['line', 'line', 'circle', 'line', 'line', 'line', 'text', 'line', 'line']);
    const arc = symbol.geometry[4] as Extract<S.Shape, { t: 'line' }>;
    // Halbkreis gegen den Uhrzeigersinn ab rechts: läuft oben durch.
    expect([arc.pts[0], arc.pts.at(-1), Math.min(...arc.pts.map((p) => p[1]))]).toEqual([[250, 500], [-250, 500], 250]);
    expect(symbol.tagAt!.at[0]).toBe(-750);
    expect(S.importElmt(element(BODY, 'master'), '10_electric/relays/test.elmt', 'x').symbol.id).toBe(symbol.id);
  });
  it('zeichnet je Anschluss den Strich, den QElectroTech selbst ergänzt', () => {
    const at = (x: number, y: number, o: string) => `<terminal x="${x}" y="${y}" orientation="${o}"/>`;
    const body = `<rect x="-6" y="-6" width="12" height="12"/>${at(0, -10, 'n')}${at(10, 0, 'e')}${at(0, 10, 's')}${at(-10, 0, 'w')}`;
    const { symbol } = S.importElmt(element(body), 'a/s.elmt', '');
    // Vom Anschlusspunkt 4 Einheiten (1 mm) nach innen.
    expect(symbol.geometry.slice(1).map((s) => (s as Extract<S.Shape, { t: 'line' }>).pts)).toEqual([
      [[0, -250], [0, -150]], [[250, 0], [150, 0]], [[0, 250], [0, 150]], [[-250, 0], [-150, 0]],
    ]);
    // Neue Version, damit Projekte nicht die eingefrorene alte Darstellung weiterverwenden.
    expect(symbol.version).toBe(4);
  });
  it('führt den Strich auch zu einem aufs Raster verschobenen Anschluss', () => {
    const { symbol } = S.importElmt(element('<rect x="-6" y="-6" width="12" height="12"/><terminal x="1" y="-10" orientation="n"/>'), 'a/s.elmt', '');
    expect([symbol.pins[0]!.x, symbol.pins[0]!.y]).toEqual([0, -250]);
    expect((symbol.geometry[1] as Extract<S.Shape, { t: 'line' }>).pts).toEqual([[0, -250], [25, -250], [25, -150]]);
  });
  it('erkennt Klemmen und Abbruchstellen, wenn die Anschlüsse passen', () => {
    const terminal = S.importElmt(element(BODY, 'terminal'), 'a/t.elmt', '').symbol;
    expect([S.symbolFunction(terminal), terminal.pins.map((p) => p.id)]).toEqual(['terminal', ['1', '2']]);
    const odd = S.importElmt(element(BODY, 'next_report'), 'a/r.elmt', '');
    expect([S.symbolFunction(odd.symbol), odd.warnings.some((w) => w.includes('Anschlusszahl'))]).toEqual(['other', true]);
  });
  it('lehnt Gefährliches und Defektes mit verständlichem Grund ab', () => {
    const cases: [string, RegExp][] = [
      ['kein xml <<<', /XML|QElectroTech/], ['<svg/>', /Kein QElectroTech/], [element(''), /Keine Zeichnung/],
      [`<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]>${element(BODY)}`, /Entitäten/], [element('<line x1="abc" y1="0" x2="0" y2="0"/>'), /Zahl/],
      [element('<line x1="1e99" y1="0" x2="0" y2="0"/>'), /Zahl/], [element(BODY + '<terminal x="0" y="0"/>'), /Richtung/],
      [element('<line x1="0" y1="0" x2="1" y2="1"/>'.repeat(600)), /Formen/], ['<a>'.repeat(100) + '</a>'.repeat(100), /verschachtelt|XML/], [' '.repeat(S.ELEMENT_LIMIT + 1), /gross/],
    ];
    for (const [source, reason] of cases) expect(() => S.importElmt(source, 'p.elmt', ''), source.slice(0, 60)).toThrow(reason);
  });
});

describe('QElectroTech-Texte', () => {
  const BOX = '<rect x="-10" y="-20" width="20" height="40"/><circle x="10" y="-5" diameter="10"/>';
  const imported = (extra: string) => S.importElmt(element(BOX + extra), 'a/text.elmt', '');
  const texts = (symbol: S.SymbolDef) => symbol.geometry.filter((s) => s.t === 'text');
  const text = (rotation: string | null, size = 10) => `<text x="-12" y="8" text="Typ" font="Sans,${size}"${rotation === null ? '' : ` rotation="${rotation}"`}/>`;
  const TURNED = 'Textdrehungen werden nicht übernommen';

  it('stellt um 270 Grad gedrehte Texte senkrecht, von unten nach oben ab demselben Punkt', () => {
    for (const rotation of ['270', '-90', '630']) {
      const { symbol, warnings } = imported(text(rotation));
      expect(texts(symbol), rotation).toEqual([{ t: 'text', at: [-300, 200], text: 'Typ', size: 330, anchor: 'start', vertical: true }]);
      expect(warnings, rotation).not.toContain(TURNED);
    }
  });
  it('legt um 90 Grad gedrehte Texte an dieselbe Stelle: unterhalb des Punkts, um die Versalhöhe nach rechts', () => {
    for (const rotation of ['90', '-270']) {
      const { symbol, warnings } = imported(text(rotation));
      // Senkrecht gelesen wird von unten nach oben, der Text endet also am Punkt; die Grundlinie liegt 0,7 × 330 rechts davon.
      expect(texts(symbol), rotation).toEqual([{ t: 'text', at: [-69, 200], text: 'Typ', size: 330, anchor: 'end', vertical: true }]);
      expect(warnings, rotation).not.toContain(TURNED);
    }
  });
  it('lässt andere Drehungen waagrecht und meldet sie', () => {
    for (const rotation of ['180', '45', '269']) {
      const { symbol, warnings } = imported(text(rotation));
      expect(texts(symbol), rotation).toEqual([{ t: 'text', at: [-300, 200], text: 'Typ', size: 330, anchor: 'start' }]);
      expect(warnings, rotation).toContain(TURNED);
    }
    for (const rotation of [null, '0', '360']) expect(imported(text(rotation)).warnings, String(rotation)).not.toContain(TURNED);
    // Gedrehte Platzhalter und Kennzeichen werden weiterhin gemeldet.
    for (const other of ['<dynamic_text x="30" y="0" rotation="270"><text>x</text></dynamic_text>', '<input x="30" y="0" text="_" rotation="270"/>', '<text x="30" y="0" text="_" rotation="90"/>'])
      expect(imported(other).warnings, other).toContain(TURNED);
  });
  it('übernimmt die Schriftgrösse mit 33 je Punkt zwischen 0,5 und 20 mm', () => {
    const size = (points: number) => texts(imported(text(null, points)).symbol).map((s) => s.size)[0];
    expect([size(1), size(2), size(3), size(9), size(60), size(100)]).toEqual([50, 66, 99, 297, 1980, 2000]);
  });
  it('setzt ein Kennzeichen, das in der Zeichnung läge, links daneben', () => {
    // Rechteck um die Zeichnung: x -250 (Rechteck) bis 500 (Kreis), y -500 bis 500. Die Grundlinie liegt 297 unter y.
    const tag = (x: number, y: number) => imported(`<dynamic_text x="${x}" y="${y}"><text>_</text><info_name>label</info_name></dynamic_text>`).symbol.tagAt;
    const beside = { at: [-350, 0], anchor: 'end' };
    expect(tag(0, 0)).toEqual(beside);
    expect(tag(18, 0)).toEqual(beside); // im Kreis, rechts vom Rechteck
    expect(tag(-10, 0)).toEqual(beside); // auf dem Rand
    expect(tag(-11, 0)).toEqual({ at: [-275, 297], anchor: 'start' });
    expect(tag(21, 0)).toEqual({ at: [525, 297], anchor: 'start' });
    expect(tag(0, -40)).toEqual({ at: [0, -703], anchor: 'start' });
    expect(tag(0, 20)).toEqual({ at: [0, 797], anchor: 'start' });
    // Gilt ebenso für ein Kennzeichen aus einem festen Text.
    expect(imported('<text x="0" y="0" text="_"/>').symbol.tagAt).toEqual(beside);
  });
  it('hält senkrechte Texte beim Platzieren, Drehen und Spiegeln an ihrem Punkt', () => {
    const { symbol } = imported(text('270') + text('90'));
    const at = (rot: S.Rot, mirror: boolean) => S.placementShapes({ id: 'p', pos: [5000, 5000], rot, mirror, symbol: 'x', deviceId: null, locationId: null }, symbol, '')
      .flatMap((s) => (s.t === 'text' ? [[s.at, s.anchor, s.vertical]] : []));
    expect(at(0, false)).toEqual([[[4700, 5200], 'start', true], [[4931, 5200], 'end', true]]);
    // Spiegeln an der senkrechten Achse ändert die Leserichtung nicht, also auch den Anker nicht.
    expect(at(0, true)).toEqual([[[5300, 5200], 'start', true], [[5069, 5200], 'end', true]]);
    // Texte bleiben beim Drehen senkrecht, nur der Punkt wandert mit.
    expect(at(90, false)).toEqual([[[4800, 4700], 'start', true], [[4800, 4931], 'end', true]]);
  });
  it('lässt bei neuer Version platzierte Symbole stehen; das neue lässt sich demselben Betriebsmittel zuordnen', () => {
    const index = new Y.Doc(), loc = new Y.Doc(), page = new Y.Doc();
    S.initDoc(index);
    const plantId = S.createPlant(index, ctx, { tag: '=A1', name: '' }).id;
    const locationId = S.createLocation(index, ctx, { plantId, tag: '+S1', name: '' }).id;
    const pageId = S.createPage(index, ctx, { locationId, name: 'M' }).id;
    const { symbol } = imported('');
    const place = (s: S.SymbolDef, x: number) => S.insertFragment({ indexDoc: index, locationDoc: loc, pageDoc: page, locationId, pageId }, ctx, S.symbolFragment(s), [x, 5000]).ids[0]!;
    const old = place({ ...symbol, version: 3 }, 5000), renewed = place(symbol, 10000);
    expect([...S.readSymbols(index).keys()].sort()).toEqual([`${symbol.id}@3`, `${symbol.id}@4`]);
    expect(S.readPage(page).placements.get(old)!.symbol).toBe(`${symbol.id}@3`);
    const deviceId = S.readPage(page).placements.get(old)!.deviceId!;
    const resolve = () => S.resolveProject({ indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index), devices: new Map([...S.readDevices(loc)].map(([d, v]) => [d, { ...v, locationId }])), terminals: new Map(), extracts: new Map([[pageId, S.extractPage(S.readPage(page))]]) });
    const own = S.readPage(page).placements.get(renewed)!.deviceId!;
    expect(S.deviceChoices(resolve(), own, '', 10).list.map((d) => d.id)).toContain(deviceId);
    S.assignToDevice(page, ctx, resolve(), renewed, deviceId, locationId);
    S.removeElements(page, ctx, [old]);
    expect([...S.readPage(page).placements.values()].map((p) => [p.id, p.deviceId])).toEqual([[renewed, deviceId]]);
  });
});

describe('QElectroTech-Import: gefüllte Flächen', () => {
  const BLACK = 'style="line-style:normal;filling:black;color:lightgray"';
  const rect = (x: number, y: number, w: number, h: number, style = BLACK) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style}/>`;
  const dot = (x: number, y: number, r: number, style = BLACK) => `<circle x="${x - r}" y="${y - r}" diameter="${2 * r}" ${style}/>`;
  const line = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const HINT = 'Dunkle Flächen sind nicht ausgefüllt';
  const run = (body: string) => {
    const { symbol, warnings } = S.importElmt(element(body), 'a/f.elmt', '');
    return { fills: symbol.geometry.flatMap((s) => ((s.t === 'line' && s.closed) || s.t === 'circle' ? [s.fill ?? false] : [])), warned: warnings.includes(HINT) };
  };

  it('lässt einen Gerätekörper, auf dem etwas liegt, ungefüllt und meldet es', () => {
    const body = '<polygon x1="-20" y1="-30" x2="20" y2="-30" x3="20" y3="30" x4="-20" y4="30" closed="true" style="filling:black;color:lightgray"/>';
    for (const content of [line(-5, 0, 5, 0), rect(-5, -5, 10, 10, ''), dot(0, 0, 3, ''), '<arc x="-5" y="-5" width="10" height="10" start="0" angle="90"/>', '<text x="0" y="0" text="L1"/>'])
      expect(run(body + content), content).toMatchObject({ warned: true, fills: expect.arrayContaining([false]) });
    expect(run(body + line(-5, 0, 5, 0)).fills).toEqual([false]);
    // Die Reihenfolge in der Datei spielt keine Rolle.
    expect(run(line(-5, 0, 5, 0) + body).fills).toEqual([false]);
    // Auch Inhalt bis an den Rand zählt, etwa ein Kreuz durch die Ecken.
    expect(run(body + line(-20, -30, 20, 30)).fills).toEqual([false]);
    // Gilt auch für gefüllte Kreise und Ellipsen.
    expect(run(dot(0, 0, 20) + line(-5, 0, 5, 0)).fills).toEqual([false]);
    expect(run(`<ellipse x="-20" y="-10" width="40" height="20" ${BLACK}/>${line(-5, 0, 5, 0)}`).fills).toEqual([false]);
    // Massgebend ist der Punkt des Textes in der Vorlage, auch wenn ein um 90 Grad gedrehter Text versetzt wird.
    expect(run(rect(0, 0, 4, 40) + '<text x="2" y="20" text="L1" rotation="90"/>').fills).toEqual([false]);
  });
  it('behält kleine Flächen, die nichts umschliessen', () => {
    const outside = [line(10, 0, 30, 0), line(-30, 20, -20, 20), '<text x="20" y="20" text="K"/>', rect(30, 30, 4, 4), dot(-30, -30, 2)].join('');
    expect(run(rect(-5, -5, 10, 10) + dot(0, 20, 2) + outside)).toEqual({ fills: [true, true, true, true], warned: false });
    // Überschneiden ist nicht Umschliessen: Die Linie endet in der Fläche, der Platzhaltertext wird gar nicht gezeichnet.
    expect(run(dot(0, 0, 5) + line(0, 0, 30, 0) + '<dynamic_text x="0" y="-3"><text>x</text></dynamic_text>')).toEqual({ fills: [true], warned: false });
    // Anschlussstriche, die der Importer ergänzt, zählen nicht.
    expect(run(rect(-10, -10, 20, 20) + '<terminal x="0" y="-10" orientation="n"/>')).toEqual({ fills: [true], warned: false });
  });
  it('füllt von verschachtelten Flächen nur die innerste und lässt deckungsgleiche gefüllt', () => {
    expect(run(dot(0, 0, 10) + dot(0, 0, 4))).toEqual({ fills: [false, true], warned: true });
    expect(run(dot(0, 0, 4) + dot(0, 0, 10) + dot(0, 0, 7))).toEqual({ fills: [true, false, false], warned: true });
    expect(run(rect(-9, -9, 18, 18) + rect(-9, -9, 9, 9))).toEqual({ fills: [false, true], warned: true });
    // Dieselbe Form doppelt, gefüllt oder als Umriss darüber, ist kein Inhalt.
    expect(run(dot(0, 0, 4) + dot(0, 0, 4) + dot(0, 0, 4, ''))).toEqual({ fills: [true, true, false], warned: false });
    const turned = '<polygon x1="5" y1="5" x2="-5" y2="5" x3="-5" y3="-5" x4="5" y4="-5"/>';
    expect(run(rect(-5, -5, 10, 10) + turned)).toEqual({ fills: [true, false], warned: false });
  });
  it('meldet auch riesige Elemente als zu viele Formen', () => {
    for (const body of [`<ellipse x="0" y="0" width="2" height="1" ${BLACK}/>`.repeat(4000), dot(0, 0, 1).repeat(5000)]) {
      expect(body.length).toBeLessThan(S.ELEMENT_LIMIT - 1000);
      expect(() => S.importElmt(element(body), 'a/g.elmt', '')).toThrow('Zu viele oder ungültige Formen');
    }
  });
});

describe('SVG-Import', () => {
  it('übernimmt nur Geometrie und meldet, was fehlt', () => {
    const { shapes, skipped } = S.importSvg(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><g><line x1="0" y1="0" x2="10" y2="0"/>
      <rect x="0" y="0" width="10" height="10"/><circle cx="5" cy="5" r="2"/><path d="M0 0 L10 10 h-5 v-5 Z C 1 1 2 2 3 3"/><text x="1" y="1">&lt;b&gt;</text></g>
      <image href="https://boese.test/x.png"/><foreignObject><div/></foreignObject><a href="javascript:alert(3)"><line x1="0" y1="0" x2="1" y2="1"/></a></svg>`);
    expect(skipped.sort()).toEqual(['Element a', 'Element foreignObject', 'Element image', 'Element script']);
    expect(JSON.stringify(shapes)).not.toMatch(/alert|http|javascript/);
    expect(shapes.filter((s) => s.t === 'text')).toEqual([expect.objectContaining({ text: '<b>' })]);
    for (const s of shapes) expect(S.shapeSchema.safeParse(s).error).toBeUndefined();
  });
  it('meldet leere und unlesbare Dateien', () => {
    expect(() => S.importSvg('<svg/>')).toThrow(/keine/);
    expect(() => S.importSvg('{}')).toThrow(S.ImportError);
    expect(() => S.importSvg('<svg><rect x="NaN" width="1" height="1"/></svg>')).toThrow(/Zahl/);
  });
});

describe('Bibliotheksdatei und Projektdatei Version 6', () => {
  it('nennt Urheber und prüft den Inhalt', () => {
    const q = S.importElmt(element(BODY), 'a.elmt', '').symbol;
    const file = S.libraryFile('Meine', [q, S.LIBRARY[0]!]);
    expect(file.attributions).toEqual(['Autorin: T. Test (CC-BY-3.0)']);
    expect(S.libraryFileSchema.safeParse(JSON.parse(JSON.stringify(file))).success).toBe(true);
    expect(S.libraryFileSchema.safeParse({ ...file, symbols: [{ ...q, geometry: [{ t: 'script' }] }] }).success).toBe(false);
  });
  it('liest eine Datei der Version 5', () => {
    expect(S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v5.voltaro', import.meta.url)))).docs.pages.size).toBe(3);
  });
});

describe('Drehstromsymbole der Grundbibliothek', () => {
  const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;
  const pins = (id: string) => lib(id).pins.map((p) => p.name);
  it('liegen mit eindeutigen Anschlüssen auf dem Raster und gelten als ungeprüft', () => {
    expect(pins('motorschutz-3p')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(pins('ueberlastrelais-3p')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(pins('hauptschalter-3p')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(pins('sicherung-3p')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(pins('ueberspannung-4p')).toEqual(['L1', 'L2', 'L3', 'N', 'PE']);
    expect(pins('frequenzumrichter')).toEqual(['L1', 'L2', 'L3', 'PE', 'U', 'V', 'W', 'PE']);
    expect(pins('motor-3ph-6')).toEqual(['U1', 'V1', 'W1', 'W2', 'U2', 'V2', 'PE']);
    for (const s of S.LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, new Set(s.pins.map((p) => p.id)).size, s.pins.every((p) => p.x % 250 === 0 && p.y % 250 === 0)], s.id).toEqual(['unverified', s.pins.length, true]);
      expect(new Set(s.pins.map((p) => `${p.x},${p.y}`)).size, s.id).toBe(s.pins.length);
    }
    expect(new Set(S.LIBRARY.map((s) => s.id)).size).toBe(S.LIBRARY.length);
  });
  it('zeigen bei Motorschutzschalter und Überlastrelais den Kontaktspiegel der Hilfskontakte', () => {
    for (const id of ['motorschutz-3p', 'ueberlastrelais-3p']) expect(S.symbolFunction(lib(id)), id).toBe('coil');
    const index = new Y.Doc(), loc = new Y.Doc(), page = new Y.Doc();
    S.initDoc(index);
    const plantId = S.createPlant(index, ctx, { tag: '=A1', name: '' }).id;
    const locationId = S.createLocation(index, ctx, { plantId, tag: '+S1', name: '' }).id;
    const pageId = S.createPage(index, ctx, { locationId, name: 'M', number: '1' }).id;
    const place = (id: string, x: number) => S.insertFragment({ indexDoc: index, locationDoc: loc, pageDoc: page, locationId, pageId }, ctx, S.symbolFragment(lib(id)), [x, 8000]).ids[0]!;
    const main = place('motorschutz-3p', 6000), aux = place('schliesser', 20000);
    S.setPlain(page, ctx, { kind: 'placements', id: aux, field: 'deviceId' }, S.readPage(page).placements.get(main)!.deviceId);
    const project = S.resolveProject({ indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index), devices: new Map([...S.readDevices(loc)].map(([d, v]) => [d, { ...v, locationId }])), terminals: new Map(), extracts: new Map([[pageId, S.extractPage(S.readPage(page))]]) });
    expect(project.annotations.get(main)!.map((a) => a.shape.text).join()).toContain('13/14');
  });
});
