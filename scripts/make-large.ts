// Erzeugt ein grosses Projekt für Leistungsmessungen: npx tsx scripts/make-large.ts <Datei> [Seiten] [Symbole je Seite] [Schienen je Seite, 0 bis 4]
// Mit Schienen liegen sie unter den Symbolen; jedes Symbol der letzten Reihe ist an eine davon abgegriffen, was am
// Anschluss mit der Kette eine zweite Leitung ergibt (durchgeschlauft gezeichnet).
//
// Grenzen, bei Messwerten mitzudenken: Alle Seiten sind gleich aufgebaut (A3 quer) und tragen nur Schliesser, jeder mit
// eigenem Betriebsmittel, also ohne Spulen, Geräte mit mehreren Kontakten, Klemmen, Kabel, Abbruchstellen, Verweise,
// Texte, Farben und verschobene Beschriftungen. Die Schienen heissen L1, L2, L3, N (mehr als 4 werden nicht angelegt,
// kein PE), alle mit Abgriffart «Punkt», und überspannen die ganze Breite; je Seite höchstens 10 Abgriffe. Ab mehr als
// 50 Symbolen je Seite liegen Symbole im Bereich der Schienen. Geschrieben wird direkt, an den Befehlen vorbei.
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';

const [file = 'gross.voltaro', pageCount = '2000', perPage = '40', railCount = '4'] = process.argv.slice(2);
const ctx: S.CommandContext = { userId: 'x', now: () => 1 };
const index = new Y.Doc();
S.initDoc(index);
const docs = S.emptyProjectDocs(index);
const symbol = S.LIBRARY.find((s) => s.id === 'basis:schliesser')!;
const key = S.freezeSymbol(index, symbol);
const plant = S.createPlant(index, ctx, { tag: '=A', name: 'Gross' }).id;
const cabinets = Array.from({ length: 50 }, (_, i) => {
  const id = S.createLocation(index, ctx, { plantId: plant, tag: `+S${i + 1}`, name: '' }).id;
  const doc = new Y.Doc();
  S.initDoc(doc);
  docs.locations.set(id, doc);
  return { id, doc };
});
const potentials = ['L1', 'L2', 'L3', 'N'].slice(0, Number(railCount)).map((name) => S.createPotential(index, ctx, name, name === 'N' ? { style: 'dash' } : {}).id);
const bounds = S.railBounds('A3L');
const pages = index.getMap<Y.Map<unknown>>('pages');
for (let n = 0; n < Number(pageCount); n++) {
  const cabinet = cabinets[n % 50]!, pageId = S.newId();
  // Direkt geschrieben: Die Befehle suchen je Aufruf die Geschwister und wären hier zu langsam.
  const page = new Y.Map<unknown>();
  for (const [k, v] of Object.entries({ locationId: cabinet.id, order: `a${String(n).padStart(5, '0')}V`, type: 'schematic', format: 'A3L' })) page.set(k, v);
  for (const [k, v] of [['number', String(Math.floor(n / 50) + 1)], ['name', `Seite ${n}`]] as const) page.set(k, Y.Array.from([{ id: S.newId(), v, mode: 'auto', by: 'x', at: 1 }]));
  pages.set(pageId, page);
  const doc = new Y.Doc();
  S.initDoc(doc);
  docs.pages.set(pageId, doc);
  const ids: string[] = [];
  S.run(cabinet.doc, ctx, '', (r) => { for (let i = 0; i < Number(perPage); i++) ids.push(r.create('devices', {}, { tag: `-${Math.floor(n / 50) + 1}K${i}` }, 'auto')); });
  S.run(doc, ctx, '', (r) => {
    const placed = ids.map((deviceId, i) => r.create('placements', { pos: [4000 + (i % 10) * 3500, 4000 + Math.floor(i / 10) * 3500], rot: 0, mirror: false, symbol: key, deviceId, locationId: cabinet.id }));
    placed.slice(1).forEach((p, i) => r.create('connections', { a: { placement: placed[i]!, pin: '14' }, b: { placement: p, pin: '13' }, via: [], color: '', crossSection: '' }, { number: '' }));
    const rails = potentials.map((potentialId, k) => ({ y: 19000 + k * S.RAIL_PITCH, id: r.create('rails', { potentialId, y: 19000 + k * S.RAIL_PITCH, x1: bounds.x1, x2: bounds.x2 }) }));
    if (rails.length) placed.slice(-10).forEach((p, i) => {
      const rail = rails[i % rails.length]!;
      const junction = r.create('junctions', { pos: [4000 + ((placed.length - Math.min(10, placed.length) + i) % 10) * 3500, rail.y], railId: rail.id });
      r.create('connections', { a: { placement: p, pin: '14' }, b: { junction }, via: [], color: '', crossSection: '' }, { number: '' });
    });
  });
}
const bytes = S.writeProjectFile(docs, `Gross ${pageCount}`, new Date());
fs.writeFileSync(file, bytes);
console.log(`${file}: ${(bytes.length / 1e6).toFixed(1)} MB`);
