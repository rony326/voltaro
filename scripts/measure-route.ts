// Misst die Wegsuche auf einer Seite mit 209 Symbolen und 200 Leitungen: npx tsx scripts/measure-route.ts
// Ausgegeben: Aufbau des Hindernisfelds, ein kurzer und ein Weg quer über die Seite (Median aus 30).
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';
const ctx: S.CommandContext = { userId: 'x', now: () => 1 };
const index = new Y.Doc(); S.initDoc(index);
const key = S.freezeSymbol(index, S.LIBRARY.find((s) => s.id === 'basis:schliesser')!);
const doc = new Y.Doc(); S.initDoc(doc);
const per = 25, wires = 200;
S.run(doc, ctx, '', (r) => {
  const ids = Array.from({ length: wires + 9 }, (_, i) => r.create('placements', { pos: [3500 + (i % per) * 1500, 4500 + Math.floor(i / per) * 2500], rot: 0, mirror: false, symbol: key }));
  for (let i = 0, made = 0; made < wires && i + 1 < ids.length; i++) { if (i % per === per - 1) continue; r.create('connections', { a: { placement: ids[i]!, pin: '14' }, b: { placement: ids[i + 1]!, pin: '14' }, via: [], color: '', crossSection: '' }, { number: '' }); made++; }
});
const model = S.readPage(doc), symbols = S.readSymbols(index);
const a = S.drawingArea('A3L'); const area: S.Box = [a.x, a.y, a.right, a.bottom];
const med = (xs: number[]) => xs.sort((p, q) => p - q)[Math.floor(xs.length / 2)]!.toFixed(1);
const tf: number[] = [], tr: number[] = [], tfar: number[] = [];
const ps = [...model.placements.values()];
for (let i = 0; i < 30; i++) {
  let t0 = performance.now(); const field = S.routeField(model, symbols, undefined, area); tf.push(performance.now() - t0);
  const end = (p: S.Placement, pin: string) => { const r = S.resolveEndpoint(model, symbols, { placement: p.id, pin })!; return { at: r.pos, dir: r.dir }; };
  t0 = performance.now(); S.findRoute(field, end(ps[3]!, '13'), end(ps[5]!, '13')); tr.push(performance.now() - t0);
  t0 = performance.now(); const far = S.findRoute(field, end(ps[0]!, '13'), end(ps[208]!, '13')); tfar.push(performance.now() - t0);
  if (i === 0) console.log('Weg über die Seite:', far ? `${far.length} Punkte` : 'keiner');
}
console.log(`Feld ${med(tf)} ms, Weg nah ${med(tr)} ms, Weg über die Seite ${med(tfar)} ms (Median, ${model.placements.size} Symbole, ${model.connections.size} Leitungen)`);
