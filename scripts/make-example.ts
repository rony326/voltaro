// Erzeugt das Beispielprojekt: npx tsx scripts/make-example.ts
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';

let clock = Date.UTC(2026, 10, 30);
const ctx: S.CommandContext = { userId: 'beispiel', now: () => ++clock };
const index = new Y.Doc();
S.initDoc(index);
const docs = S.emptyProjectDocs(index);
const plant = S.createPlant(index, ctx, { tag: '=A1', name: 'Förderanlage' }).id;
const [l1, l2, l3, neutral, p24] = ['L1', 'L2', 'L3', 'N', '+24V'].map((name) => S.createPotential(index, ctx, name).id) as [string, string, string, string, string];
type Stub = { pageId: string; id: string; doc: Y.Doc };
const stubs: Record<string, Stub> = {};
/** Verknüpft zwei Abbruchstellen in beide Richtungen lesbar: Quelle zeigt auf Ziel. */
const link = (from: Stub, to: Stub) => S.setValue(from.doc, ctx, { kind: 'placements', id: from.id, field: 'ref' }, S.linkValue(to.pageId, to.id));
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

function cabinet(tag: string, name: string) {
  const id = S.createLocation(index, ctx, { plantId: plant, tag, name }).id;
  const doc = new Y.Doc();
  S.initDoc(doc);
  docs.locations.set(id, doc);
  return { id, doc };
}

function sheet(location: { id: string; doc: Y.Doc }, name: string) {
  const pageId = S.createPage(index, ctx, { locationId: location.id, name }).id;
  const pageDoc = new Y.Doc();
  S.initDoc(pageDoc);
  docs.pages.set(pageId, pageDoc);
  const target = { indexDoc: index, locationDoc: location.doc, pageDoc, locationId: location.id, pageId };
  const place = (symbol: string, x: number, y: number) => S.insertFragment(target, ctx, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
  const pin = (placement: string, p: string): S.WireTarget => ({ type: 'pin', placement, pin: p });
  const wire = (a: [string, string], b: [string, string], core?: { number: string; color: string; mm2: string }) => {
    const before = new Set(S.readPage(pageDoc).connections.keys());
    if (!S.connect(pageDoc, ctx, S.readSymbols(index), pin(...a), pin(...b))) throw new Error('Verbindung fehlgeschlagen');
    if (!core) return;
    for (const id of S.readPage(pageDoc).connections.keys()) {
      if (before.has(id)) continue;
      S.setValue(pageDoc, ctx, { kind: 'connections', id, field: 'number' }, core.number);
      S.setPlain(pageDoc, ctx, { kind: 'connections', id, field: 'color' }, core.color);
      S.setPlain(pageDoc, ctx, { kind: 'connections', id, field: 'crossSection' }, core.mm2);
    }
  };
  const text = (x: number, y: number, value: string) => S.createText(pageDoc, ctx, [x * 100, y * 100], value);
  const share = (placement: string, as: string) => S.setPlain(pageDoc, ctx, { kind: 'placements', id: placement, field: 'deviceId' }, S.readPage(pageDoc).placements.get(as)!.deviceId);
  const stub = (placement: string, anschluss: string, x: number, y: number, potential: string) => {
    const link = place('abbruch', x, y);
    wire([link, '1'], [placement, anschluss]);
    S.setPlain(pageDoc, ctx, { kind: 'placements', id: link, field: 'potentialId' }, potential);
    return { pageId, id: link, doc: pageDoc };
  };
  /** Herstellergerät als Gerätekasten. */
  const part = (id: string, x: number, y: number) => {
    const symbol = [...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY].find((s) => s.id === id)!;
    return S.insertFragment(target, ctx, S.symbolFragment(symbol), [x * 100, y * 100]).ids[0]!;
  };
  return { place, part, wire, text, share, stub, pageDoc, pageId };
}

const main = cabinet('+S1', 'Hauptschrank');
{
  const p = sheet(main, 'Motorabgang Förderband');
  const f = p.place('ls-3p', 80, 60), q = p.place('hauptkontakte-3p', 80, 110), m = p.place('motor-3ph', 87.5, 190), pe = p.place('pe', 102.5, 215);
  [['2', '1'], ['4', '3'], ['6', '5']].forEach(([a, b], i) => p.wire([f, a!], [q, b!], { number: String(i + 1), color: 'BK', mm2: '2.5' }));
  [['2', 'U1'], ['4', 'V1'], ['6', 'W1']].forEach(([a, b], i) => p.wire([q, a!], [m, b!], { number: String(i + 4), color: 'BK', mm2: '2.5' }));
  p.wire([m, 'PE'], [pe, 'PE']);
  p.text(60, 35, 'Hauptstromkreis 3 × 400 V');
  stubs.l1 = p.stub(f, '1', 80, 45, l1);
  p.stub(f, '3', 87.5, 45, l2);
  p.stub(f, '5', 95, 45, l3);
}
{
  const p = sheet(main, 'Steuerung');
  const f = p.place('ls-1p', 80, 50), off = p.place('taster-oe', 80, 80), on = p.place('taster-s', 80, 110), coil = p.place('schuetz-spule', 80, 150);
  const hold = p.place('schliesser', 120, 110), lamp = p.place('meldeleuchte', 160, 150), n = p.place('n', 80, 185);
  p.share(hold, coil);
  p.wire([f, '2'], [off, '21']);
  p.wire([off, '22'], [on, '13']);
  p.wire([on, '14'], [coil, 'A1']);
  p.wire([off, '22'], [hold, '13']);
  p.wire([hold, '14'], [coil, 'A1']);
  p.wire([coil, 'A1'], [lamp, 'X1']);
  p.wire([coil, 'A2'], [n, 'N']);
  p.wire([coil, 'A2'], [lamp, 'X2']);
  const signal = p.place('abbruch', 160, 100);
  const relais = p.place('relais-spule', 160, 120);
  p.wire([signal, '1'], [relais, 'A1']);
  p.wire([relais, 'A2'], [lamp, 'X2']);
  S.setPlain(p.pageDoc, ctx, { kind: 'placements', id: signal, field: 'potentialId' }, p24);
  stubs.signal = { pageId: p.pageId, id: signal, doc: p.pageDoc };
  p.text(60, 25, 'Selbsthaltung mit Betriebsmeldung');
  link(p.stub(f, '1', 80, 35, l1), stubs.l1);
}
{
  const p = sheet(main, 'Gebäudeautomation');
  const knx = p.part('knx:spannungsversorgung', 100, 110), relays = p.part('loxone:relay-extension', 270, 110);
  p.text(60, 35, 'KNX und Loxone, Anschlüsse ungeprüft');
  // Speisung vom Hauptschalter über Abbruchstellen.
  p.stub(knx, 'L', 85, 55, l1);
  p.stub(knx, 'N', 90, 55, neutral);
  p.stub(relays, '+24V', 230, 55, p24);
}
const field = cabinet('+S2', 'Feldverteiler');
{
  const p = sheet(field, 'Sensorik');
  const supply = p.place('netzteil', 80, 90), sensor = p.place('sensor-3l', 150, 130), terminal = p.place('klemme', 155, 175);
  p.wire([supply, '+'], [sensor, 'BN'], { number: '21', color: 'BN', mm2: '0.75' });
  p.wire([supply, '-'], [sensor, 'BU'], { number: '22', color: 'BU', mm2: '0.75' });
  p.wire([sensor, 'BK'], [terminal, '1']);
  // Speisung aus dem Hauptschrank und Signal zurück: schrankübergreifende Verweise.
  p.stub(supply, 'L', 77.5, 60, l1);
  p.stub(supply, 'N', 82.5, 60, neutral);
  link(p.stub(terminal, '2', 155, 195, p24), { pageId: stubs.signal.pageId, id: stubs.signal.id, doc: stubs.signal.doc });
  p.text(60, 35, 'Versorgung und Näherungsschalter');
  // Zweite Klemme als Brücke zum 0-V-Potenzial, dazu zwei Reserveklemmen.
  const zero = p.place('klemme', 185, 175);
  p.wire([sensor, 'BU'], [zero, '1']);
  const strip = S.readPage(p.pageDoc).placements.get(terminal)!.deviceId!;
  for (let i = 0; i < 2; i++) S.createTerminal(field.doc, ctx, { stripId: strip, reserve: true });
  const cable = S.createCable(index, ctx, { tag: '-W1', type: 'Ölflex 5×0.75', cores: 5, crossSection: '0.75' }).id;
  const cores = S.cableCores(S.readIndex(index), cable);
  const assign = (placement: string, pin: string, core: number) => {
    const found = [...S.readPage(p.pageDoc).connections.values()].find((c) => [c.a, c.b].some((e) => 'placement' in e && e.placement === placement && e.pin === pin))!;
    S.setPlain(p.pageDoc, ctx, { kind: 'connections', id: found.id, field: 'coreId' }, cores[core]!.id);
  };
  assign(terminal, '2', 0);
}
// Angaben für Deckblatt, Schriftfeld, Legende und Stückliste.
for (const [key, value] of Object.entries({ customer: 'Muster Förderbau AG', projectNumber: '2026-117', creator: 'A. Muster', checker: 'B. Beispiel', date: '30.11.2026', revision: 'A' }))
  S.setSetting(index, ctx, S.fieldSettingKey(key), value);
S.setSetting(index, ctx, 'rev:erstausgabe', { location: null, index: 'A', date: '30.11.2026', text: 'Erstausgabe zur Prüfung', by: 'AM' });
const PURPOSE: Record<string, [string, string, string]> = {
  'basis:ls-3p': ['F1 Förderband', 'LS C16 3-polig', 'Motorabgang Förderband, Hauptstromkreis'],
  'basis:ls-1p': ['F2 Steuerung', 'LS B6 1-polig', 'Steuerspannung Hauptschrank'],
};
const symbols = S.readSymbols(index);
for (const page of docs.pages.values()) for (const p of S.readPage(page).placements.values()) {
  const data = PURPOSE[symbols.get(p.symbol)!.id];
  if (!data || !p.deviceId || !p.locationId) continue;
  (['label', 'type', 'purpose'] as const).forEach((field, i) => S.setValue(docs.locations.get(p.locationId!)!, ctx, { kind: 'devices', id: p.deviceId!, field }, data[i]!));
}
fs.writeFileSync('examples/beispiel.voltaro', S.writeProjectFile(docs, 'Beispiel Förderanlage', new Date(Date.UTC(2026, 10, 30))));
console.log('examples/beispiel.voltaro geschrieben');
