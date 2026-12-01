// Misst die Leitungsführung beim Ziehen eines Symbols: npx tsx scripts/measure-wires.ts
// Eine Seite mit 50, 100 und 200 Leitungen in vier Anordnungen, je 80 gemessene Ziehschritte nach 10 zum Einlaufen.
// Ausgegeben werden Median und 95-%-Wert von `wireRoutes`, allein und mit Farben, Linienarten und Verbindungspunkten.
// Ohne Zeichnen im Browser. Messwerte in PLAN.md, Abschnitt 12.
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';
const ctx: S.CommandContext = { userId: 'x', now: () => 1 };
function build(wires: number, kind: 'kette' | 'schienen' | 'stern' | 'ohne') {
  const index = new Y.Doc(); S.initDoc(index);
  const key = S.freezeSymbol(index, S.LIBRARY.find((s) => s.id === 'basis:schliesser')!);
  const potentials = ['L1', 'L2', 'L3', 'N'].map((n) => S.createPotential(index, ctx, n).id);
  const doc = new Y.Doc(); S.initDoc(doc);
  const per = 25;
  S.run(doc, ctx, '', (r) => {
    const place = (i: number) => r.create('placements', { pos: [3500 + (i % per) * 1500, 4500 + Math.floor(i / per) * 2500], rot: 0, mirror: false, symbol: key });
    const wire = (a: object, b: object) => r.create('connections', { a, b, via: [], color: '', crossSection: '' }, { number: '' });
    if (kind === 'schienen') {
      // Je Symbol zwei Leitungen am selben Anschluss: Abgriff zur Schiene und Weiterschlaufen zum Nachbarn.
      const rails = potentials.map((potentialId, k) => ({ y: 22000 + k * 750, id: r.create('rails', { potentialId, y: 22000 + k * 750, x1: 3500, x2: 39500 }) }));
      const ids = Array.from({ length: Math.ceil(wires / 2) }, (_, i) => place(i));
      for (let i = 0, made = 0; made < wires; i++) {
        const rail = rails[i % 4]!, x = 3500 + (i % per) * 1500;
        const junction = r.create('junctions', { pos: [x, rail.y], railId: rail.id });
        wire({ placement: ids[i]!, pin: '14' }, { junction }); made++;
        if (made < wires && ids[i + 1]) { wire({ placement: ids[i]!, pin: '14' }, { placement: ids[i + 1]!, pin: '14' }); made++; }
      }
      return;
    }
    if (kind === 'stern') {
      const ids = Array.from({ length: wires + 1 }, (_, i) => place(i));
      for (let i = 1; i <= wires; i++) wire({ placement: ids[0]!, pin: '14' }, { placement: ids[i]!, pin: '14' });
      return;
    }
    const ids = Array.from({ length: wires + Math.ceil(wires / (per - 1)) }, (_, i) => place(i));
    for (let i = 0, made = 0; made < wires && i + 1 < ids.length; i++) {
      if (i % per === per - 1) continue;
      // «ohne»: je Anschluss nur eine Leitung (14 → 13), also nichts durchzuschlaufen.
      wire({ placement: ids[i]!, pin: '14' }, { placement: ids[i + 1]!, pin: kind === 'ohne' ? '13' : '14' }); made++;
    }
  });
  return { model: S.readPage(doc), symbols: S.readSymbols(index), potentials: S.readIndex(index).potentials };
}
for (const kind of ['ohne', 'kette', 'schienen', 'stern'] as const) for (const wires of [50, 100, 200]) {
  const { model, symbols, potentials } = build(wires, kind);
  const held = [...model.placements.values()][Math.min(12, model.placements.size - 1)]!;
  const routing: number[] = [], all: number[] = [];
  for (let i = 0; i < 90; i++) {
    const delta = ((i % 12) - 6) * 250;
    const shown = { ...model, placements: new Map(model.placements).set(held.id, { ...held, pos: [held.pos[0] + delta, held.pos[1] + delta] as S.Pt }) };
    const a = performance.now();
    const routes = S.wireRoutes(shown, symbols, potentials);
    const b = performance.now();
    S.wireStyles(shown, potentials); const looks = S.wireLooks(shown, { potentials, wireColors: new Map() }); S.wireCodes(shown, looks, routes.paths); S.branchShapes(shown, symbols, looks, routes);
    const c = performance.now();
    if (i >= 10) { routing.push(b - a); all.push(c - a); }
  }
  const q = (l: number[], p: number) => [...l].sort((x, y) => x - y)[Math.floor(l.length * p)]!.toFixed(1);
  console.log(`${kind} ${wires}: Leitungen ${model.connections.size}, durchgeschlauft ${S.pinLoops(model, symbols).size}; wireRoutes Median ${q(routing, 0.5)} ms, 95 % ${q(routing, 0.95)} ms; mit Farben, Linienarten, Punkten Median ${q(all, 0.5)} ms, 95 % ${q(all, 0.95)} ms`);
}
