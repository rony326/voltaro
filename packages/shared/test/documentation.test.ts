import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function plant() {
  const index = new Y.Doc();
  S.initDoc(index);
  const plantId = S.createPlant(index, A, { tag: '=A1', name: 'Halle' }).id;
  const cabinet = (tag: string) => ({ id: S.createLocation(index, A, { plantId, tag, name: `Schrank ${tag}` }).id, doc: new Y.Doc() });
  const s1 = cabinet('+S1'), s2 = cabinet('+S2');
  const pages = new Map<string, Y.Doc>();
  const page = (cab: typeof s1, number: string, name = `Seite ${number}`) => {
    const pageId = S.createPage(index, A, { locationId: cab.id, name, number }).id;
    const doc = new Y.Doc();
    pages.set(pageId, doc);
    const target = { indexDoc: index, locationDoc: cab.doc, pageDoc: doc, locationId: cab.id, pageId };
    const place = (symbol: string, x: number, y: number) => S.insertFragment(target, A, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
    const device = (id: string) => S.readPage(doc).placements.get(id)!.deviceId!;
    const set = (id: string, field: S.DeviceData, value: string) => S.setValue(cab.doc, A, { kind: 'devices', id: device(id), field }, value);
    return { id: pageId, doc, place, device, set, target };
  };
  const context = (): S.DocContext => {
    const symbols = S.readSymbols(index);
    const both = [s1, s2];
    const models = new Map([...pages].map(([id, d]) => [id, S.readPage(d)]));
    const project = S.resolveProject({
      indexDoc: index, index: S.readIndex(index), symbols,
      devices: new Map(both.flatMap((c) => [...S.readDevices(c.doc)].map(([id, d]) => [id, { ...d, locationId: c.id }] as const))),
      terminals: new Map(both.flatMap((c) => [...S.readTerminals(c.doc)].map(([id, t]) => [id, { ...t, locationId: c.id }] as const))),
      extracts: new Map([...models].map(([id, m]) => [id, S.extractPage(m)])),
    });
    return { projectName: 'Förderanlage', indexDoc: index, project, symbols, pages: models };
  };
  const setting = (key: string, value: unknown) => S.setSetting(index, A, key, value);
  return { index, s1, s2, page, context, setting };
}
const T_QR = S.T.qrCaption;
const texts = (sheet: S.Sheet) => sheet.draw().shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []));

describe('QR-Code auf dem Deckblatt', () => {
  const qr = (): S.QrCode => {
    const size = 21, dark = new Array<boolean>(size * size).fill(false);
    const set = (x: number, y: number) => { dark[y * size + x] = true; };
    for (let i = 0; i < 7; i++) { set(i, 0); set(i, 6); set(0, i); set(6, i); }
    set(8, 8); set(9, 8); set(10, 8); set(12, 15); set(20, 20);
    return { size, dark };
  };
  const code = qr();
  const darkCount = code.dark.filter(Boolean).length;
  const filled = (sheet: S.Sheet) => sheet.draw().shapes.flatMap((s) => (s.t === 'line' && s.closed && s.fill && s.pts.length === 4 ? [s.pts] : []));
  // Rechtecke des Codes: nur kleine gefüllte Vierecke (Rahmen und Schriftfeld sind nicht gefüllt oder gross).
  const rects = (sheet: S.Sheet) => filled(sheet).map((pts) => {
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  it('Deckblatt zeichnet den QR-Code', () => {
    const p = plant();
    const [cover] = S.buildDocumentation(p.context(), { locations: [p.s1.id], qr: { [p.s1.id]: code } });
    const base = rects(S.buildDocumentation(p.context(), { locations: [p.s1.id] })[0]!);
    const all = rects(cover!);
    const added = all.filter((r) => !base.some((b) => b.x0 === r.x0 && b.x1 === r.x1 && b.y0 === r.y0 && b.y1 === r.y1));
    const module = Math.min(...added.map((r) => r.y1 - r.y0));
    expect(module * 21).toBeGreaterThanOrEqual(2500);
    const x0 = Math.min(...added.map((r) => r.x0)), y0 = Math.min(...added.map((r) => r.y0));
    expect(Math.max(...added.map((r) => r.x1)) - x0).toBe(21 * module);
    expect(added.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.y1 - r.y0), 0)).toBe(darkCount * module * module);
    const grid = new Set<string>();
    for (const r of added) for (let x = r.x0; x < r.x1; x += module) for (let y = r.y0; y < r.y1; y += module) grid.add(`${(x - x0) / module},${(y - y0) / module}`);
    expect(grid.size).toBe(darkCount);
    code.dark.forEach((d, i) => expect(grid.has(`${i % 21},${Math.floor(i / 21)}`)).toBe(d));
    expect(added.length).toBeLessThan(darkCount);
    expect(texts(cover!)).toContain(T_QR);
  });
  it('Module werden ohne sichtbaren Rand gezeichnet (kleinste Linienstärke)', () => {
    const p = plant();
    const [cover] = S.buildDocumentation(p.context(), { locations: [p.s1.id], qr: { [p.s1.id]: code } });
    const base = S.buildDocumentation(p.context(), { locations: [p.s1.id] })[0]!.draw().shapes.length;
    const modules = cover!.draw().shapes.filter((s) => s.t === 'line' && s.closed && s.fill && s.pts.length === 4).slice(-(cover!.draw().shapes.length - base - 1));
    expect(modules.length).toBeGreaterThan(0);
    for (const m of modules) expect(m.t === 'line' && (m.w ?? S.LINE_WIDTH)).toBeLessThanOrEqual(1);
  });
  it('ohne qr oder für anderen Schrank bleibt das Deckblatt unverändert', () => {
    const p = plant();
    const plain = S.buildDocumentation(p.context(), { locations: [p.s1.id] })[0]!.draw();
    expect(S.buildDocumentation(p.context(), { locations: [p.s1.id], qr: {} })[0]!.draw()).toEqual(plain);
    expect(S.buildDocumentation(p.context(), { locations: [p.s1.id], qr: { [p.s2.id]: code } })[0]!.draw()).toEqual(plain);
  });
  it('Feldtexte laufen auch bei vielen langen Feldern nicht in Code und Ruhezone', () => {
    const p = plant();
    for (let i = 0; i < 14; i++) {
      p.setting(`custom:f${String(i).padStart(2, '0')}`, { label: `Eigenes Feld ${i}` });
      p.setting(S.fieldSettingKey(`custom-f${String(i).padStart(2, '0')}`), 'Ein sehr langer Wert der weit nach rechts reicht und trotzdem passen muss');
    }
    const [plain, withCode] = [undefined, { [p.s1.id]: code }].map((qr) => S.buildDocumentation(p.context(), { locations: [p.s1.id], ...(qr ? { qr } : {}) })[0]!);
    expect(S.buildDocumentation(p.context(), { locations: [p.s1.id] })[0]!.draw().shapes.filter((s) => s.t === 'text' && s.at[0] > 20000 && s.at[1] > 17000).length).toBeGreaterThanOrEqual(17);
    const base = rects(plain!);
    const added = rects(withCode!).filter((r) => !base.some((b) => b.x0 === r.x0 && b.x1 === r.x1 && b.y0 === r.y0 && b.y1 === r.y1));
    const module = Math.min(...added.map((r) => r.y1 - r.y0)), quiet = 4 * module;
    const box = { x0: Math.min(...added.map((r) => r.x0)) - quiet, x1: Math.max(...added.map((r) => r.x1)) + quiet, y0: Math.min(...added.map((r) => r.y0)) - quiet, y1: Math.max(...added.map((r) => r.y1)) + quiet };
    for (const t of withCode!.draw().shapes) {
      if (t.t !== 'text' || t.text === T_QR) continue;
      const hit = t.at[0] < box.x1 && t.at[0] + S.textWidth(t.text, t.size) > box.x0 && t.at[1] - t.size < box.y1 && t.at[1] + t.size * 0.3 > box.y0;
      expect(hit, `${t.text} bei ${t.at.join(',')}`).toBe(false);
    }
  });
  it('steht oben rechts, auf der Höhe von Logo und Projektname', () => {
    const p = plant();
    const [plain, withCode] = [undefined, { [p.s1.id]: code }].map((qr) => S.buildDocumentation(p.context(), { locations: [p.s1.id], ...(qr ? { qr } : {}) })[0]!);
    const base = rects(plain!);
    const added = rects(withCode!).filter((r) => !base.some((b) => b.x0 === r.x0 && b.x1 === r.x1 && b.y0 === r.y0 && b.y1 === r.y1));
    expect(Math.min(...added.map((r) => r.y0))).toBe(2500);
    expect(Math.max(...added.map((r) => r.x1))).toBe(38000);
    const caption = withCode!.draw().shapes.find((s) => s.t === 'text' && s.text === T_QR);
    expect(caption?.t === 'text' && caption.at[1]).toBeLessThan(9000 - 1200);
  });
  it('lange Überschriften laufen nicht in einen grossen Code', () => {
    const p = plant();
    // Sehr lange Adresse: grosser Code, der bis zur Überschrift hinunter reicht.
    const big = (() => { const size = 85, dark = new Array<boolean>(size * size).fill(false); dark[0] = dark[size * size - 1] = true; return { size, dark }; })();
    const context = { ...p.context(), projectName: 'Ein sehr langer Projektname '.repeat(6) };
    const [plain, withCode] = [undefined, { [p.s1.id]: big }].map((qr) => S.buildDocumentation(context, { locations: [p.s1.id], ...(qr ? { qr } : {}) })[0]!);
    const base = rects(plain!);
    const added = rects(withCode!).filter((r) => !base.some((b) => b.x0 === r.x0 && b.x1 === r.x1 && b.y0 === r.y0 && b.y1 === r.y1));
    const quiet = 4 * 100;
    const box = { x0: Math.min(...added.map((r) => r.x0)) - quiet, y0: 2500 - quiet, y1: 2500 + 85 * 100 + quiet };
    for (const t of withCode!.draw().shapes) {
      if (t.t !== 'text' || t.text === T_QR) continue;
      const hit = t.at[0] + S.textWidth(t.text, t.size) > box.x0 && t.at[1] - t.size < box.y1 && t.at[1] + t.size * 0.3 > box.y0;
      expect(hit, `${t.text} bei ${t.at.join(',')}`).toBe(false);
    }
  });
  it('Gesamtdeckblatt ohne Code', () => {
    const p = plant();
    const plain = S.buildDocumentation(p.context())[0]!.draw();
    expect(S.buildDocumentation(p.context(), { qr: { [p.s1.id]: code, [p.s2.id]: code } })[0]!.draw()).toEqual(plain);
  });
});

describe('Eigene QR-Adresse', () => {
  it('nimmt nur http- und https-Adressen bis 500 Zeichen ohne Anmeldedaten', () => {
    expect(S.parseQrUrl(' https://files.example.ch/plaene/S1.pdf ')).toBe('https://files.example.ch/plaene/S1.pdf');
    expect(S.parseQrUrl('http://192.168.1.20/S1.pdf')).toBe('http://192.168.1.20/S1.pdf');
    for (const bad of ['', '   ', 'files.example.ch/S1.pdf', 'javascript:alert(1)', 'data:text/html,x', 'ftp://files.example.ch/a.pdf', 'file:///etc/passwd',
      'https://user:secret@files.example.ch/a.pdf', 'https://user@files.example.ch/a.pdf', `https://files.example.ch/${'x'.repeat(480)}`, 42, null, undefined, { href: 'https://a.ch' }])
      expect(S.parseQrUrl(bad), JSON.stringify(bad) ?? 'undefined').toBeNull();
    expect(S.parseQrUrl(`https://a.ch/${'x'.repeat(500 - 'https://a.ch/'.length)}`)).not.toBeNull();
  });
  it('liegt je Schrank in den Einstellungen; Ungültiges zählt nicht', () => {
    const p = plant();
    expect(S.readQrUrl(p.index, p.s1.id)).toBeNull();
    p.setting(S.qrUrlKey(p.s1.id), 'https://files.example.ch/S1.pdf');
    expect(S.readQrUrl(p.index, p.s1.id)).toBe('https://files.example.ch/S1.pdf');
    expect(S.readQrUrl(p.index, p.s2.id)).toBeNull();
    p.setting(S.qrUrlKey(p.s2.id), 'javascript:alert(1)');
    expect(S.readQrUrl(p.index, p.s2.id)).toBeNull();
    expect(S.qrUrlKey(p.s1.id).startsWith(`loc:${p.s1.id}:`)).toBe(true);
  });
});

describe('Betriebsmitteldaten', () => {
  it('verlieren bei gleichzeitigem erstem Setzen nichts und werden beim Kopieren übernommen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('ls-1p', 60, 60);
    const other = new Y.Doc();
    sync(p.s1.doc, other);
    a.set(f, 'purpose', 'Licht');
    S.setValue(other, B, { kind: 'devices', id: a.device(f), field: 'purpose' }, 'Steckdosen');
    sync(p.s1.doc, other);
    const purpose = S.readDevices(p.s1.doc).get(a.device(f))!.data!.purpose!;
    expect(purpose.candidates.map((c) => c.v).sort()).toEqual(['Licht', 'Steckdosen']);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'purpose' }, 'Licht');
    a.set(f, 'type', 'C16');
    const fragment = S.extractFragment(S.readPage(a.doc), S.readSymbols(p.index), [f], S.readDevices(p.s1.doc));
    const copy = S.insertFragment(a.target, A, fragment, [20000, 6000]).ids[0]!;
    const data = S.readDevices(p.s1.doc).get(a.device(copy))!.data!;
    expect([data.type!.value, data.purpose!.value]).toEqual(['C16', 'Licht']);
  });
});

describe('Projektdaten', () => {
  it('nimmt Felder je Schrank vor denen des Projekts, samt eigenen Feldern', () => {
    const p = plant();
    p.setting('field:customer', 'Muster AG');
    p.setting('field:creator', 'AM');
    p.setting(S.fieldSettingKey('creator', p.s2.id), 'BK');
    p.setting('custom:1', { label: 'Standort' });
    p.setting('field:custom-1', 'Werk 2');
    expect(S.fieldValues(p.index, p.s1.id)).toMatchObject({ customer: 'Muster AG', creator: 'AM', Standort: 'Werk 2' });
    expect(S.fieldValues(p.index, p.s2.id).creator).toBe('BK');
  });
  it('nimmt nur gültige Logos und Vorlagen', () => {
    const ok = { data: PNG, gray: PNG, width: 100, height: 50 };
    expect(S.parseLogo(ok)).not.toBeNull();
    for (const bad of [null, { ...ok, data: 'data:image/svg+xml;base64,PHN2Zz4=' }, { ...ok, data: 'data:image/png;base64,AAAA' }, { ...ok, data: PNG + 'A'.repeat(S.LOGO_MAX_CHARS) }, { ...ok, width: 0 }, { ...ok, data: 'https://x/y.png' }])
      expect(S.parseLogo(bad)).toBeNull();
    expect(S.titleSchema.safeParse(S.DEFAULT_TITLE).success).toBe(true);
    const p = plant();
    p.setting('titleBlock', [{ x: 900, w: 500, y: 0, h: 100, label: '', value: '', size: 200 }]);
    expect(S.titleTemplate(p.index)).toBe(S.DEFAULT_TITLE);
    p.setting('titleBlock', [{ x: 0, w: 1000, y: 0, h: 2000, label: 'Nur', value: '{customer} | {unbekannt}', size: 300 }]);
    p.setting('field:customer', 'Muster AG');
    const block = S.titleBlock('A3L', S.titleTemplate(p.index), S.fieldValues(p.index), null);
    expect(block.shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []))).toEqual(['Nur', 'Muster AG |']);
  });
  it('bricht um, ohne die Breite zu überschreiten', () => {
    const lines = S.wrapText(`Steckdosen Büro ${'x'.repeat(80)} Ende`, 4000, 250, 5);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(S.textWidth(l, 250)).toBeLessThanOrEqual(4000);
    expect(S.wrapText('a '.repeat(500), 1000, 250, 3).at(-1)).toContain('…');
  });
});

describe('Legenden und Listen', () => {
  const filled = () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '1');
    const f10 = a.place('ls-1p', 60, 60), f2 = a.place('fi-4p', 100, 60), q = a.place('schuetz-spule', 160, 60), other = c.place('ls-1p', 60, 60);
    a.set(f10, 'purpose', 'Steckdosen Büro'); a.set(f10, 'type', 'LS C16'); a.set(f10, 'label', 'Sicherung 10');
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f10), field: 'tag' }, '-F10');
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f2), field: 'tag' }, '-F2');
    c.set(other, 'purpose', 'FREMD');
    return { p, a, q };
  };
  it('listet in der Sicherungslegende nur Schutzorgane des Schranks, natürlich sortiert', () => {
    const { p } = filled();
    const [legend] = S.readLegends(p.index);
    const table = S.legendTable(p.context(), p.s1.id, legend!);
    expect(table.columns.map((c) => c.label)).toEqual(['Kennzeichen', 'Beschriftung', 'Typ', 'Verwendungszweck']);
    expect(table.rows.map((r) => r.cells)).toEqual([['-F2', '', '', ''], ['-F10', 'Sicherung 10', 'LS C16', 'Steckdosen Büro']]);
  });
  it('erlaubt eigene Legenden und das Ändern oder Löschen der vorgegebenen', () => {
    const { p } = filled();
    p.setting('legend:x', { name: 'Schütze', categories: ['Schütze und Relais'], format: 'A4L', pageRef: true });
    expect(S.readLegends(p.index).map((l) => l.name)).toEqual(['Sicherungslegende', 'Schütze']);
    expect(S.legendTable(p.context(), p.s1.id, S.readLegends(p.index)[1]!).rows[0]!.cells.at(-1)).toBe('1.4');
    // Die vorgegebene Überschrift folgt dem Verweisformat, eine eigene bleibt.
    expect(S.legendTable(p.context(), p.s1.id, S.readLegends(p.index)[1]!).columns.at(-1)!.label).toBe('Seite.Pfad');
    p.setting('refFormat', '/');
    expect(S.legendTable(p.context(), p.s1.id, S.readLegends(p.index)[1]!).columns.at(-1)!.label).toBe('Seite/Pfad');
    p.setting('legend:x', { name: 'Schütze', categories: ['Schütze und Relais'], format: 'A4L', pageRef: true, columns: [{ field: 'pageRef', label: 'Blatt', width: 10 }] });
    expect(S.legendTable(p.context(), p.s1.id, S.readLegends(p.index)[1]!).columns.map((c) => c.label)).toEqual(['Blatt']);
    p.setting('refFormat', '.');
    p.setting('legend:sicherungen', { ...S.DEFAULT_LEGEND, deletedAt: 1 });
    expect(S.readLegends(p.index).map((l) => l.name)).toEqual(['Schütze']);
  });
  it('führt Stückliste und Kabelliste', () => {
    const { p, a, q } = filled();
    const t = a.place('klemme', 60, 150);
    const stripId = a.device(t);
    S.createTerminal(p.s1.doc, A, { stripId });
    expect(S.partsList(p.context(), p.s1.id).rows.map((r) => r.cells.slice(0, 3))).toContainEqual([S.readDevices(p.s1.doc).get(stripId)!.tag.value, 'Klemmenleiste', '2']);
    S.connect(a.doc, A, S.readSymbols(p.index), { type: 'pin', placement: q, pin: 'A2' }, { type: 'pin', placement: t, pin: '2' });
    expect(S.cableList(p.context(), p.s1.id).rows).toEqual([]);
    const cable = S.createCable(p.index, A, { type: 'NYM', cores: 2, crossSection: '1.5' }).id;
    const [core] = S.cableCores(S.readIndex(p.index), cable);
    S.setPlain(a.doc, A, { kind: 'connections', id: [...S.readPage(a.doc).connections.keys()][0]!, field: 'coreId' }, core!.id);
    const rows = S.cableList(p.context(), p.s1.id).rows;
    expect(rows.map((r) => [r.cells[0], r.cells[2], r.cells[7]])).toEqual([['-W1', '1', '1'], ['-W1', '2', 'frei']]);
    expect(rows[0]!.cells[5]).toContain('A2');
    expect(S.cableList(p.context(), p.s2.id).rows).toEqual([]);
    expect(S.tableCsv(S.asLines(S.cableList(p.context(), p.s1.id)))).toContain("'-W1;NYM;1");
  });
});

describe('Zusammenstellung', () => {
  const full = () => {
    const p = plant();
    const a = p.page(p.s1, '1', 'Einspeisung'), b = p.page(p.s1, '2', 'Steuerung'), c = p.page(p.s2, '1', 'Feld');
    const x = a.place('abbruch', 60, 60), y = c.place('abbruch', 60, 60);
    const f = b.place('ls-1p', 60, 60);
    b.set(f, 'purpose', 'Licht');
    b.place('klemme', 100, 100);
    S.setValue(a.doc, A, { kind: 'placements', id: x, field: 'ref' }, S.linkValue(c.id, y));
    p.setting('rev:1', { location: null, index: 'A', date: '30.11.2026', text: 'Erstausgabe', by: 'AM' });
    p.setting('rev:2', { location: p.s2.id, index: 'B', date: '1.12.2026', text: 'NURS2', by: 'BK' });
    return { p, a, b, c };
  };
  it('ordnet je Schrank Deckblatt, Verzeichnis, Revisionen, Symbole, Pläne, Klemmenplan, Legende, Listen mit eigener Blattfolge', () => {
    const { p } = full();
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    expect(sheets.map((s) => s.part)).toEqual(['cover', 'toc', 'revisions', 'symbols', 'schematics', 'schematics', 'terminals', 'legends', 'parts']);
    expect(new Set(sheets.map((s) => s.section))).toEqual(new Set(['=A1+S1 Schrank +S1']));
    expect(texts(sheets[0]!)).toEqual(expect.arrayContaining(['Förderanlage', '1 / 9']));
    expect(texts(sheets[4]!)).toEqual(expect.arrayContaining(['Blatt 1', '5 / 9']));
    // Das Verzeichnis nennt die Blattfolge, auf der jedes Blatt steht.
    const toc = texts(sheets[1]!);
    const at = toc.indexOf('Einspeisung');
    expect(toc.slice(at - 2, at)).toEqual(['5', '1']);
    expect(sheets.flatMap(texts)).not.toContain('NURS2');
    // Der Verweis in den anderen Schrank ist auch allein verständlich.
    expect(texts(sheets[4]!).some((t) => t.startsWith('→ +S2/1.'))).toBe(true);
  });
  it('Tabellenblätter haben keine Zeilen A–F; der Klemmenplan folgt dem Verweisformat', () => {
    const { p } = full();
    p.setting('rowsA3L', 6);
    p.setting('rowsA4P', 6);
    const letters = (sheet: S.Sheet) => sheet.draw().shapes.filter((s) => s.t === 'text' && s.at[0] < 2000 && /^[A-J]$/.test(s.text));
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    expect(sheets.filter((s) => s.part === 'schematics').every((s) => letters(s).length === 6)).toBe(true);
    for (const s of sheets.filter((x) => x.part !== 'schematics')) expect(letters(s), s.part).toEqual([]);
    const terminals = () => texts(S.buildDocumentation(p.context(), { locations: [p.s1.id] }).find((s) => s.part === 'terminals')!);
    expect(terminals()).toContain('Seite.Pfad');
    p.setting('refFormat', '/');
    expect(terminals()).toContain('Seite/Pfad');
    expect(terminals()).not.toContain('Seite.Pfad');
  });
  it('stellt der ganzen Anlage Gesamtdeckblatt und Gesamtverzeichnis voran und zählt je Schrank neu', () => {
    const { p } = full();
    const sheets = S.buildDocumentation(p.context());
    expect(sheets.slice(0, 2).map((s) => [s.part, s.section])).toEqual([['cover', 'Gesamtanlage'], ['toc', 'Gesamtanlage']]);
    const second = sheets.find((s) => s.section.includes('+S2'))!;
    expect(texts(second).some((t) => /^1 \/ \d+$/.test(t))).toBe(true);
    expect(texts(sheets[1]!)).toEqual(expect.arrayContaining(['=A1+S1 Schrank +S1', '=A1+S2 Schrank +S2']));
  });
  it('gibt einzelne Seiten, Leisten, Legenden und ausgewählte Bestandteile aus', () => {
    const { p, a } = full();
    const context = p.context();
    const parts = (o: S.DocOptions) => S.buildDocumentation(context, o).map((s) => s.part);
    expect(parts({ pages: [a.id] })).toEqual(['schematics']);
    expect(parts({ strip: context.project.strips()[0]!.id })).toEqual(['terminals']);
    expect(parts({ legend: 'sicherungen' })).toEqual(['legends']);
    expect(parts({ locations: [p.s1.id], parts: ['schematics', 'parts'] })).toEqual(['schematics', 'schematics', 'parts']);
    expect(parts({ locations: [S.newId()] })).toEqual([]);
  });
  it('gibt für einen leeren Schrank nur das Deckblatt aus', () => {
    const p = plant();
    expect(S.buildDocumentation(p.context(), { locations: [p.s1.id] }).map((s) => s.part)).toEqual(['cover']);
  });
  it('verteilt lange Listen auf Blätter, ohne Zeilen zu verlieren oder überzulaufen', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ cells: [`-F${i}`, 'Sehr langer Verwendungszweck '.repeat(i % 7)] }));
    const result = S.paginateTable('A4P', [{ label: 'a', width: 1 }, { label: 'b', width: 2 }], rows);
    expect(result.pages.length).toBeGreaterThan(5);
    expect(result.pages.flat()).toHaveLength(500);
    for (const page of result.pages) expect(page.reduce((s, r) => s + r.height, 0)).toBeLessThan(42000 - 4700);
  });
});

describe('Projektdatei Version 5', () => {
  it('liest eine Datei der Version 4', () => {
    expect(S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v4.voltaro', import.meta.url)))).docs.pages.size).toBe(3);
  });
});

describe('Darstellung', () => {
  it('nennt in der Kabelliste das Ziel hinter einer Abbruchstelle, nicht die Abbruchstelle', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '1');
    const t = a.place('klemme', 60, 60), out = a.place('abbruch', 60, 100), back = c.place('abbruch', 60, 60), lamp = c.place('meldeleuchte', 60, 100);
    S.connect(a.doc, A, S.readSymbols(p.index), { type: 'pin', placement: t, pin: '2' }, { type: 'pin', placement: out, pin: '1' });
    S.connect(c.doc, A, S.readSymbols(p.index), { type: 'pin', placement: back, pin: '1' }, { type: 'pin', placement: lamp, pin: 'X1' });
    S.setValue(a.doc, A, { kind: 'placements', id: out, field: 'ref' }, S.linkValue(c.id, back));
    const cable = S.createCable(p.index, A, { type: '', cores: 1 }).id;
    S.setPlain(a.doc, A, { kind: 'connections', id: [...S.readPage(a.doc).connections.keys()][0]!, field: 'coreId' }, S.cableCores(S.readIndex(p.index), cable)[0]!.id);
    const [row] = S.cableList(p.context(), p.s1.id).rows;
    expect(row!.cells[5]).toMatch(/^\+S1-.*X.*:1$/);
    expect(row!.cells[6]).toMatch(/^\+S2-.*:X1$/);
    expect(row!.cells.join()).not.toContain('Abbruchstelle');
  });
  it('verkleinert kurze Werte im schmalen Schriftfeld, statt sie umzubrechen', () => {
    const block = S.titleBlock('A4P', S.DEFAULT_TITLE, { page: 'G12.3', project: 'P' }, null);
    expect(block.shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []))).toContain('Blatt G12.3');
  });
});

describe('Blatt «Farben»', () => {
  const filled = () => {
    const p = plant();
    S.applyColorTemplate(p.index, A);
    p.page(p.s1, '1', 'Einspeisung').place('klemme', 60, 60);
    return p;
  };
  const colorSheets = (p: ReturnType<typeof plant>, options: S.DocOptions = {}) =>
    S.buildDocumentation(p.context(), { locations: [p.s1.id], ...options }).filter((s) => s.part === 'colors');
  /** Farbmuster: die farbig gezeichneten Linien des Blatts. */
  const samples = (sheet: S.Sheet) => sheet.draw().shapes.flatMap((s) => (s.t === 'line' && s.color ? [s] : []));

  it('führt alle zwölf Einträge mit Kürzel, Farbmuster und Nutzung', () => {
    const p = filled();
    const [sheet, ...rest] = colorSheets(p);
    expect(rest).toEqual([]);
    expect([sheet!.name, sheet!.number, sheet!.format]).toEqual(['Farben', 'F1', 'A3L']);
    const table = S.colorTable(p.context());
    expect(table.columns.map((c) => c.label)).toEqual(['Kürzel', 'Farbe', 'Nutzung']);
    expect(table.rows.map((r) => [r.cells[0], r.cells[2]])).toEqual(S.WIRE_COLOR_TEMPLATE.map((c) => [c.code, c.usage]));
    const shown = texts(sheet!);
    for (const c of S.WIRE_COLOR_TEMPLATE) expect(shown, c.code).toContain(c.code);
    // Das Muster ersetzt den Text: Jedes Kürzel steht nur in seiner Spalte.
    expect(shown.filter((t) => t === 'GNGE')).toHaveLength(1);
    expect(shown).toContain('Steuerspannung AC');
    const lines = samples(sheet!);
    expect(lines).toHaveLength(12);
    // Zweifarbig wie die Leitung; Weiss wird hellgrau.
    expect(lines[0]).toMatchObject({ color: '#8b4513' });
    expect(lines[0]).not.toHaveProperty('color2');
    expect(lines[4]).toMatchObject({ color: '#2e9e3f', color2: '#f2d500' });
    expect(lines[7]).toMatchObject({ color: '#c0c0c0', color2: '#0d2f81' });
    // Jedes Muster liegt waagrecht in der Spalte «Farbe» und in einer eigenen Zeile.
    for (const l of lines) expect(l.pts[0]![1]).toBe(l.pts[1]![1]);
    expect(new Set(lines.map((l) => l.pts[0]![1])).size).toBe(12);
  });
  it('steht nach der Stückliste, vor der Kabelliste, und im Inhaltsverzeichnis', () => {
    expect(S.DOC_PARTS.slice(-3)).toEqual(['parts', 'colors', 'cables']);
    expect(S.PART_NAMES.colors).toBe('Farben');
    const p = filled();
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    expect(sheets.map((s) => s.part).slice(-2)).toEqual(['parts', 'colors']);
    const toc = texts(sheets.find((s) => s.part === 'toc')!);
    expect(toc.filter((t) => t === 'Farben')).toHaveLength(2);
    expect(toc).toContain('F1');
  });
  it('erscheint in jeder Schrankdokumentation und lässt sich abwählen', () => {
    const p = filled();
    const all = S.buildDocumentation(p.context()).filter((s) => s.part === 'colors');
    expect(all.map((s) => s.section)).toEqual(['=A1+S1 Schrank +S1', '=A1+S2 Schrank +S2']);
    expect(colorSheets(p, { parts: ['colors'] }).map((s) => s.number)).toEqual(['F1']);
    expect(colorSheets(p, { parts: ['schematics'] })).toEqual([]);
  });
  it('entfällt bei leerer Tabelle, auch wenn alle Einträge gelöscht sind', () => {
    const p = plant();
    expect(colorSheets(p)).toEqual([]);
    const id = S.createWireColor(p.index, A, { code: 'TQ', color: '#00aa00' }).id;
    expect(colorSheets(p)).toHaveLength(1);
    S.deleteWireColor(p.index, A, id);
    expect(colorSheets(p)).toEqual([]);
  });
  it('lässt schwarzweiss die Muster weg und nennt die Farbe im Kürzel', () => {
    const p = filled();
    const [sheet] = colorSheets(p, { blackWhite: true });
    expect(samples(sheet!)).toEqual([]);
    for (const c of S.WIRE_COLOR_TEMPLATE) expect(texts(sheet!).filter((t) => t === c.code), c.code).toHaveLength(2);
  });
  it('verteilt eine lange Tabelle auf Blätter', () => {
    const p = plant();
    for (let i = 0; i < 80; i++) S.createWireColor(p.index, A, { code: `F${100 + i}`, color: '#00aa00' });
    const sheets = colorSheets(p);
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.map((s) => s.number)).toEqual(sheets.map((_, i) => `F${i + 1}`));
    expect(sheets.flatMap(samples)).toHaveLength(80);
  });
});

describe('Blatt «Symbolverzeichnis»', () => {
  const legend = (p: ReturnType<typeof plant>, cabinet = p.s1) => S.symbolLegend(p.context(), cabinet.id);
  const names = (p: ReturnType<typeof plant>, cabinet = p.s1) => legend(p, cabinet).rows.map((r) => r.cells[1]);
  const symbolSheets = (p: ReturnType<typeof plant>, options: S.DocOptions = {}) => S.buildDocumentation(p.context(), { locations: [p.s1.id], ...options }).filter((s) => s.part === 'symbols');

  it('listet die Symbole des Schranks einmal, nach Gruppe und Name, mit Kennbuchstabe', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2'), c = p.page(p.s2, '1');
    a.place('ls-1p', 60, 60); a.place('ls-1p', 100, 60); b.place('schliesser', 60, 60); b.place('klemme', 100, 100); b.place('erde', 60, 120);
    c.place('hauptkontakte-3p', 60, 60);
    const table = legend(p);
    expect(table.columns.map((x) => x.label)).toEqual(['Symbol', 'Name', 'Kennbuchstabe', 'Gruppe']);
    const found = table.rows.map((r) => [r.cells[1], r.cells[2], r.cells[3]]);
    expect(found).toEqual([...found].sort((x, y) => x[2]!.localeCompare(y[2]!, 'de-CH') || x[0]!.localeCompare(y[0]!, 'de-CH')));
    expect(found).toEqual(expect.arrayContaining([['Leitungsschutzschalter 1-polig', 'F', 'Schutzorgane'], ['Schliesser', 'K', 'Kontakte'], ['Klemme', 'X', 'Klemmen und Stecker']]));
    expect(names(p).filter((n) => n === 'Leitungsschutzschalter 1-polig')).toHaveLength(1);
    expect(names(p)).not.toContain('Hauptkontakte 3-polig');
    expect(names(p, p.s2)).toEqual(['Hauptkontakte 3-polig']);
    expect(table.rows.every((r) => r.symbol?.cell === 0 && r.symbol.shapes.length > 0 && r.cells[0] === '')).toBe(true);
  });
  it('lässt den Kennbuchstaben leer, wo das Symbol keinen hat, und folgt der Übersteuerung des Projekts', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    a.place('ls-1p', 60, 60); a.place('erde', 100, 60);
    expect(legend(p).rows.map((r) => r.cells[2])).toContain('');
    p.setting('letter:basis:ls-1p', 'FC');
    expect(legend(p).rows.find((r) => r.cells[1] === 'Leitungsschutzschalter 1-polig')!.cells[2]).toBe('FC');
  });
  it('zeigt eine Gerätekasten-Zeichnung ohne Anschlussnamen', () => {
    const p = plant();
    const box = S.deviceBox({ id: 'kasten:x', name: 'Mein Gerät', category: 'Gerätekasten', letter: 'K', top: ['L', 'N'], bottom: ['A', 'B'] });
    S.insertFragment(p.page(p.s1, '1').target, A, S.symbolFragment(box), [6000, 6000]);
    const row = legend(p).rows[0]!;
    expect(row.cells.slice(1)).toEqual(['Mein Gerät', 'K', 'Gerätekasten']);
    expect(row.symbol!.shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []))).toEqual([]);
  });

  describe('Zeichnung', () => {
    const box = { x: 1000, y: 2000, w: 4000, h: 1400 };
    const inside = (shapes: S.Shape[]) => { const b = S.shapeBounds(shapes)!; return b[0] >= box.x - 1 && b[1] >= box.y - 1 && b[2] <= box.x + box.w + 1 && b[3] <= box.y + box.h + 1; };
    it('verkleinert Grosses samt Schrift, ohne das Seitenverhältnis zu ändern', () => {
      const big = S.LIBRARY.find((s) => s.id === 'basis:motorschutz-3p')!.geometry;
      const [x1, y1, x2, y2] = S.shapeBounds(big)!;
      const fitted = S.fitShapes(big, box);
      const [fx1, fy1, fx2, fy2] = S.shapeBounds(fitted)!;
      expect(inside(fitted)).toBe(true);
      expect((fx2 - fx1) / (fy2 - fy1)).toBeCloseTo((x2 - x1) / (y2 - y1), 1);
      expect(fy2 - fy1).toBeLessThanOrEqual(box.h + 1);
      const text = (g: S.Shape[]) => g.flatMap((s) => (s.t === 'text' ? [s.size] : []))[0]!;
      expect(text(fitted)).toBeLessThan(text(big));
    });
    it('vergrössert Kleines nie und stellt es mittig', () => {
      const small = S.LIBRARY.find((s) => s.id === 'basis:klemme')!.geometry;
      const [x1, , x2] = S.shapeBounds(small)!;
      const fitted = S.fitShapes(small, box);
      const [fx1, fy1, fx2, fy2] = S.shapeBounds(fitted)!;
      expect(fx2 - fx1).toBeCloseTo(x2 - x1, 0);
      expect((fx1 + fx2) / 2).toBeCloseTo(box.x + box.w / 2, 0);
      expect((fy1 + fy2) / 2).toBeCloseTo(box.y + box.h / 2, 0);
    });
    it('verträgt Formen ohne Ausdehnung und leere Listen', () => {
      expect(S.shapeBounds([])).toBeNull();
      expect(S.fitShapes([], box)).toEqual([]);
      const dot: S.Shape[] = [{ t: 'circle', c: [5, 5], r: 1 }];
      expect(inside(S.fitShapes(dot, box))).toBe(true);
    });
    it('liegt im Blatt innerhalb der Symbolspalte', () => {
      const p = plant();
      const a = p.page(p.s1, '1');
      a.place('ls-3p', 60, 60); a.place('motorschutz-3p', 100, 60);
      const [sheet] = symbolSheets(p);
      const drawn = sheet!.draw().shapes;
      const columnRight = drawn.filter((s) => s.t === 'line' && s.pts.length === 2 && s.pts[0]![0] === s.pts[1]![0] && s.w === 15).map((s) => (s.t === 'line' ? s.pts[0]![0] : 0)).sort((x, y) => x - y)[0]!;
      const left = S.FRAME.left;
      const symbolShapes = drawn.filter((s) => s.t === 'line' && s.w !== 15 && s.w !== 50 && s.pts.every((pt) => pt[0] > left && pt[0] < columnRight));
      expect(symbolShapes.length).toBeGreaterThan(0);
    });
  });

  describe('Teil der Dokumentation', () => {
    it('steht nach den Revisionen, vor den Stromlaufplänen, und im Inhaltsverzeichnis', () => {
      expect(S.DOC_PARTS.slice(2, 5)).toEqual(['revisions', 'symbols', 'schematics']);
      expect(S.PART_NAMES.symbols).toBe('Symbolverzeichnis');
      const p = plant();
      p.page(p.s1, '1').place('ls-1p', 60, 60);
      const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
      const order = sheets.map((s) => s.part);
      expect(order.indexOf('symbols')).toBe(order.indexOf('schematics') - 1);
      const toc = texts(sheets.find((s) => s.part === 'toc')!);
      expect(toc.filter((t) => t === 'Symbolverzeichnis')).toHaveLength(2);
      expect(toc).toContain('Y1');
    });
    it('erscheint in jeder Schrankdokumentation mit deren Symbolen und lässt sich abwählen', () => {
      const p = plant();
      p.page(p.s1, '1').place('ls-1p', 60, 60);
      p.page(p.s2, '1').place('schliesser', 60, 60);
      const all = S.buildDocumentation(p.context()).filter((s) => s.part === 'symbols');
      expect(all.map((s) => s.section)).toEqual(['=A1+S1 Schrank +S1', '=A1+S2 Schrank +S2']);
      expect(all.map((s) => texts(s).includes('Schliesser'))).toEqual([false, true]);
      expect(symbolSheets(p, { parts: ['symbols'] }).map((s) => s.number)).toEqual(['Y1']);
      expect(symbolSheets(p, { parts: ['schematics'] })).toEqual([]);
    });
    it('entfällt ohne Symbole', () => {
      const p = plant();
      p.page(p.s1, '1');
      expect(symbolSheets(p)).toEqual([]);
    });
    it('verteilt viele Symbole auf Blätter, ohne Zeilen zu verlieren, und jede Zeile ist hoch genug für die Zeichnung', () => {
      const p = plant();
      const a = p.page(p.s1, '1');
      for (const s of S.LIBRARY.filter((x) => x.id !== 'basis:klemmenkasten')) S.insertFragment(a.target, A, S.symbolFragment(s), [6000, 6000]);
      const table = legend(p);
      expect(table.rows.length).toBe(S.LIBRARY.length);
      const { pages } = S.paginateTable('A3L', table.columns, table.rows);
      expect(pages.length).toBeGreaterThan(1);
      expect(pages.flat().map((x) => x.row)).toEqual(table.rows);
      expect(pages.flat().every((x) => x.height >= S.SYMBOL_ROW)).toBe(true);
      const sheets = symbolSheets(p);
      expect(sheets.map((s) => s.number)).toEqual(sheets.map((_, i) => `Y${i + 1}`));
      expect(sheets.flatMap(texts).filter((t) => t === 'Schliesser')).toHaveLength(1);
    });
  });
});

describe('Teil «Fronten»', () => {
  /** Schrank +S1 mit einem Stromlaufplan und einer Front-Seite (Vorgabe Massstab 1:5). */
  const withFront = (format?: S.PageFormat) => {
    const p = plant();
    const schematic = p.page(p.s1, '1');
    schematic.place('schliesser', 100, 100);
    const front = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Tür', number: '20', type: 'front', ...(format ? { format } : {}) }).id;
    return { p, schematic, front };
  };
  const lines = (sheet: S.Sheet) => sheet.draw().shapes.filter((s): s is Extract<S.Shape, { t: 'line' }> => s.t === 'line');

  it('kennt den Teil und gibt Front-Seiten in der Standardausgabe aus', () => {
    expect(S.DOC_PARTS).toContain('fronts');
    expect(S.PART_NAMES.fronts).toBe('Fronten');
    const { p, front } = withFront();
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    const fronts = sheets.filter((s) => s.part === 'fronts');
    expect(fronts.map((s) => [s.pageId, s.name, s.number, s.format, s.scale])).toEqual([[front, 'Tür', '20', 'A3L', 5]]);
    // Gleich nach den Stromlaufplänen.
    expect(sheets.map((s) => s.part).indexOf('fronts')).toBe(sheets.map((s) => s.part).lastIndexOf('schematics') + 1);
  });

  it('lässt Front-Seiten aus, wenn der Teil fehlt', () => {
    const { p } = withFront();
    const parts = S.DOC_PARTS.filter((x) => x !== 'fronts');
    expect(S.buildDocumentation(p.context(), { parts }).filter((s) => s.part === 'fronts')).toEqual([]);
    expect(S.buildDocumentation(p.context(), { parts: ['schematics'] }).map((s) => s.part)).toEqual(['schematics']);
  });

  it('zeichnet eine leere Front mit vergrössertem Rahmen; Stromlaufpläne bleiben bei Massstab 1', () => {
    const { p } = withFront();
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    const sheet = sheets.find((s) => s.part === 'fronts')!;
    const right = (x: S.Sheet) => Math.max(...lines(x).flatMap((l) => l.pts.map((pt) => pt[0])));
    const schematic = sheets.find((s) => s.part === 'schematics')!;
    expect(schematic.scale).toBeUndefined();
    // Der Rahmen ist fünfmal so gross wie der eines Stromlaufplans, die Linien entsprechend breiter.
    expect(right(sheet)).toBe(5 * right(schematic));
    expect(lines(sheet).every((l) => (l.w ?? S.LINE_WIDTH) >= 5 * 25)).toBe(true);
  });

  it('zeichnet Gehäuse und Geräte der Front', () => {
    const { p, front } = withFront();
    const doc = new Y.Doc();
    S.createPanel(doc, A, { pos: [10000, 10000], w: 60000, h: 80000, kind: 'door' });
    const context = p.context();
    context.pages.set(front, S.readPage(doc));
    const sheet = S.buildDocumentation(context, { locations: [p.s1.id] }).find((s) => s.part === 'fronts')!;
    expect(lines(sheet).some((l) => l.closed && l.pts.some((pt) => pt[0] === 70000 && pt[1] === 90000))).toBe(true);
  });

  it('führt Front-Seiten im Inhaltsverzeichnis mit der Art «Front»', () => {
    const { p } = withFront();
    const sheets = S.buildDocumentation(p.context(), { locations: [p.s1.id] });
    const toc = texts(sheets.find((s) => s.part === 'toc')!);
    const at = toc.indexOf('Tür');
    expect(toc.slice(at - 1, at + 2)).toEqual(['20', 'Tür', 'Front']);
    expect(toc).toContain('Stromlaufpläne');
  });

  it('nennt im Schriftfeld den Gesamtmassstab: A4 quer und 1:5 ergibt 1:7,1', () => {
    const { p } = withFront('A4L');
    const sheet = S.buildDocumentation(p.context(), { locations: [p.s1.id] }).find((s) => s.part === 'fronts')!;
    expect(texts(sheet)).toContain('Front (1:7,1)');
    const a3 = withFront();
    expect(texts(S.buildDocumentation(a3.p.context(), { locations: [a3.p.s1.id] }).find((s) => s.part === 'fronts')!)).toContain('Front (1:5)');
  });

  it('zeichnet Pfade und Zeilen wie der Editor, im Massstab der Seite', () => {
    const { p } = withFront();
    p.setting('rowsA3L', 4);
    const location = S.readIndex(p.index).locations.get(p.s1.id);
    const [paths, rows] = [S.pathCount(p.index, location, 'A3L'), S.rowCount(p.index, location, 'A3L')];
    expect([paths > 0, rows]).toEqual([true, 4]);
    const sheet = S.buildDocumentation(p.context(), { locations: [p.s1.id] }).find((s) => s.part === 'fronts')!;
    const shown = sheet.draw().shapes.filter((s): s is Extract<S.Shape, { t: 'text' }> => s.t === 'text');
    // Pfadnummern mittig über den fünffach vergrösserten Spalten, so wie die Auswertung den Pfad bestimmt.
    const edges = S.pathEdges('A3L', paths).map((e) => e * 5);
    for (let i = 0; i < paths; i++) {
      const label = shown.find((t) => t.text === String(i + 1) && t.at[0] === 5 * Math.round((edges[i]! / 5 + edges[i + 1]! / 5) / 2));
      expect(label, `Pfad ${i + 1}`).toBeDefined();
      expect(label!.size).toBe(5 * 300);
    }
    const letters = shown.filter((t) => /^[A-D]$/.test(t.text) && t.at[0] < 5 * S.FRAME.left).map((t) => t.text);
    expect(letters).toEqual(['A', 'B', 'C', 'D']);
  });

  it('gibt einzelne Front-Seiten aus', () => {
    const { p, schematic, front } = withFront();
    expect(S.buildDocumentation(p.context(), { pages: [front] }).map((s) => [s.part, s.pageId])).toEqual([['fronts', front]]);
    expect(S.buildDocumentation(p.context(), { pages: [schematic.id] }).map((s) => s.part)).toEqual(['schematics']);
  });
});
