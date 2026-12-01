// Erzeugt ein grosses Projekt für Leistungsmessungen: npx tsx scripts/make-large.ts <Datei> [Seiten] [Symbole je Seite] [Schienen je Seite, 0 bis 4] [farben]
// Mit Schienen liegen sie unter den Symbolen; jedes Symbol der letzten Reihe ist an eine davon abgegriffen, was am
// Anschluss mit der Kette eine zweite Leitung ergibt (durchgeschlauft gezeichnet).
//
// Mit `farben` stehen statt der Schliesser einpolige Leitungsschutzschalter (durchgehende Pole, gleiche Kette mit den
// Anschlüssen 1 und 2), die Vorlage der Farbtabelle ist angelegt, jede achte Leitung der Kette trägt selbst einen
// zweifarbigen Eintrag, und alle Abgriffe hängen an der Schiene L1: So erbt die ganze Kette L1 (bei verschiedenen
// Potenzialen bliebe sie als Widerspruch schwarz). Ein Stand ohne Farbtabelle (Vergleichsmessung) erhält dieselben
// Symbole und Leitungen ohne Farbangaben.
//
// Grenzen, bei Messwerten mitzudenken: Alle Seiten sind gleich aufgebaut (A3 quer) und tragen nur eine Symbolart, jedes
// mit eigenem Betriebsmittel, also ohne Spulen, Geräte mit mehreren Kontakten, Klemmen, Kabel, Abbruchstellen, Verweise,
// Texte und verschobene Beschriftungen. Die Schienen heissen L1, L2, L3, N (mehr als 4 werden nicht angelegt,
// kein PE), alle mit Abgriffart «Punkt», und überspannen die ganze Breite; je Seite höchstens 10 Abgriffe. Ab mehr als
// 50 Symbolen je Seite liegen Symbole im Bereich der Schienen. Geschrieben wird direkt, an den Befehlen vorbei.
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';

const [file = 'gross.voltaro', pageCount = '2000', perPage = '40', railCount = '4', variant = ''] = process.argv.slice(2);
if (variant && variant !== 'farben') throw new Error(`Unbekannte Angabe «${variant}»; möglich ist «farben»`);
const colored = variant === 'farben';
const ctx: S.CommandContext = { userId: 'x', now: () => 1 };
const index = new Y.Doc();
S.initDoc(index);
const docs = S.emptyProjectDocs(index);
const symbol = S.LIBRARY.find((s) => s.id === (colored ? 'basis:ls-1p' : 'basis:schliesser'))!;
const [pinIn, pinOut] = colored ? ['1', '2'] : ['13', '14'];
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
// Die Vergleichsmessung kopiert dieses Skript in einen Stand, der die Farbtabelle noch nicht kennt.
let wireColor: string | undefined;
if (colored && 'applyColorTemplate' in S) {
  S.applyColorTemplate(index, ctx);
  wireColor = S.sortedWireColors(S.readIndex(index)).find((c) => c.code.value === 'GNGE')!.id;
}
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
    placed.slice(1).forEach((p, i) => r.create('connections', { a: { placement: placed[i]!, pin: pinOut }, b: { placement: p, pin: pinIn }, via: [], color: '', crossSection: '', ...(wireColor && i % 8 === 3 ? { colorId: wireColor } : {}) }, { number: '' }));
    const rails = potentials.map((potentialId, k) => ({ y: 19000 + k * S.RAIL_PITCH, id: r.create('rails', { potentialId, y: 19000 + k * S.RAIL_PITCH, x1: bounds.x1, x2: bounds.x2 }) }));
    if (rails.length) placed.slice(-10).forEach((p, i) => {
      const rail = rails[colored ? 0 : i % rails.length]!;
      const junction = r.create('junctions', { pos: [4000 + ((placed.length - Math.min(10, placed.length) + i) % 10) * 3500, rail.y], railId: rail.id });
      r.create('connections', { a: { placement: p, pin: pinOut }, b: { junction }, via: [], color: '', crossSection: '' }, { number: '' });
    });
  });
}
const bytes = S.writeProjectFile(docs, `Gross ${pageCount}`, new Date());
fs.writeFileSync(file, bytes);
console.log(`${file}: ${(bytes.length / 1e6).toFixed(1)} MB`);
