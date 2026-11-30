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
  const target = { indexDoc: index, locationDoc: location.doc, pageDoc, locationId: location.id };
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
  return { place, wire, text, share };
}

const main = cabinet('+S1', 'Hauptschrank');
{
  const p = sheet(main, 'Motorabgang Förderband');
  const f = p.place('ls-3p', 80, 60), q = p.place('hauptkontakte-3p', 80, 110), m = p.place('motor-3ph', 87.5, 190), pe = p.place('pe', 102.5, 215);
  [['2', '1'], ['4', '3'], ['6', '5']].forEach(([a, b], i) => p.wire([f, a!], [q, b!], { number: String(i + 1), color: 'BK', mm2: '2.5' }));
  [['2', 'U1'], ['4', 'V1'], ['6', 'W1']].forEach(([a, b], i) => p.wire([q, a!], [m, b!], { number: String(i + 4), color: 'BK', mm2: '2.5' }));
  p.wire([m, 'PE'], [pe, 'PE']);
  p.text(60, 35, 'Hauptstromkreis 3 × 400 V');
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
  p.text(60, 35, 'Selbsthaltung mit Betriebsmeldung');
}
const field = cabinet('+S2', 'Feldverteiler');
{
  const p = sheet(field, 'Sensorik');
  const supply = p.place('netzteil', 80, 70), sensor = p.place('sensor-3l', 150, 120), terminal = p.place('klemme', 150, 170);
  p.wire([supply, '+'], [sensor, 'BN']);
  p.wire([supply, '-'], [sensor, 'BU']);
  p.wire([sensor, 'BK'], [terminal, '1']);
}
fs.writeFileSync('examples/beispiel.voltaro', S.writeProjectFile(docs, 'Beispiel Förderanlage', new Date(Date.UTC(2026, 10, 30))));
console.log('examples/beispiel.voltaro geschrieben');
