/** Zufällige parallele Änderungen auf mehreren Kopien: alle konvergieren, nichts geht verloren, Fixiertes bleibt. */
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';

/** Wiederholbarer Zufall, damit ein Fehlschlag nachstellbar ist. */
function random(seed: number) {
  let state = seed >>> 0 || 1;
  const next = (n: number) => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state % n; };
  return { next, pick: <T>(list: T[]): T | undefined => list[next(list.length || 1)] };
}

let clock = 0;
function replica(base: Y.Doc, name: string) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(base));
  const ctx: S.CommandContext = { userId: name, now: () => ++clock };
  return { name, doc, ctx, history: new S.CommandHistory(ctx) };
}
const merge = (a: Y.Doc, b: Y.Doc) => Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));

describe('Zufällige parallele Änderungen', () => {
  for (let seed = 1; seed <= 40; seed++)
    it(`Betriebsmittel, Startwert ${seed}`, () => {
      const r = random(seed);
      const base = new Y.Doc();
      S.initDoc(base);
      const copies = ['anna', 'beat', 'cleo'].map((n) => replica(base, n));
      const created = new Set<string>();
      /** Von Hand gesetzte Werte, die seither niemand von Hand ersetzt oder zurückgenommen hat. */
      const manual: { id: string; value: string }[] = [];
      let n = 0;
      for (let step = 0; step < 120; step++) {
        const c = r.pick(copies)!;
        const ids = [...S.readDevices(c.doc).keys()];
        const id = r.pick(ids);
        const action = r.next(10);
        if (action === 0 || !id) { const made = S.createDevice(c.doc, c.ctx, `-F${++n}`); c.history.push(made.applied); created.add(made.id); }
        else if (action === 1 || action === 2) c.history.push(S.setValue(c.doc, c.ctx, { kind: 'devices', id, field: 'tag' }, `-H${++n}`));
        else if (action === 3) c.history.push(S.setValue(c.doc, c.ctx, { kind: 'devices', id, field: 'purpose' }, `Zweck ${++n}`));
        else if (action === 4) c.history.push(S.suggestValue(c.doc, c.ctx, { kind: 'devices', id, field: 'tag' }, `-A${++n}`));
        else if (action === 5) c.history.undo();
        else if (action === 6) c.history.redo();
        else merge(r.pick(copies)!.doc, c.doc);
      }
      // Danach setzt jemand Werte von Hand; Automatik auf veralteten Kopien läuft parallel.
      for (const c of copies) for (const o of copies) merge(o.doc, c.doc);
      const [a, b, c] = copies as [typeof copies[0], typeof copies[0], typeof copies[0]];
      for (const id of created) if (r.next(3) === 0 && !S.readDevices(a.doc).get(id)!.tag.conflict) { const value = `-FIX${++n}`; S.setValue(a.doc, a.ctx, { kind: 'devices', id, field: 'tag' }, value); manual.push({ id, value }); }
      for (const id of created) { S.suggestValue(b.doc, b.ctx, { kind: 'devices', id, field: 'tag' }, `-AUTO${++n}`); merge(a.doc, c.doc); S.suggestValue(c.doc, c.ctx, { kind: 'devices', id, field: 'tag' }, `-AUTO${++n}`); }
      // In zufälliger Reihenfolge abgleichen, bis alle alles kennen.
      for (let i = 0; i < 20; i++) merge(r.pick(copies)!.doc, r.pick(copies)!.doc);
      for (const x of copies) for (const y of copies) merge(x.doc, y.doc);

      const views = copies.map((x) => S.readDevices(x.doc));
      for (const view of views.slice(1)) expect(view).toEqual(views[0]);
      expect([...views[0]!.keys()].sort()).toEqual([...created].sort());
      for (const { id, value } of manual) expect(views[0]!.get(id)!.tag.candidates.map((e) => e.v)).toContain(value);
      // Export und Import erhalten Werte, Modus und Konflikte.
      const docs = S.emptyProjectDocs(new Y.Doc());
      S.initDoc(docs.index);
      const location = S.newId();
      docs.locations.set(location, copies[0]!.doc);
      const again = S.readProjectFile(S.writeProjectFile(docs, 'Zufall', new Date(Date.UTC(2026, 0, 1)))).docs.locations.get(location)!;
      expect(S.readDevices(again)).toEqual(views[0]);
    });
});

describe('Zufällige parallele Änderungen an Schienen', () => {
  for (let seed = 1; seed <= 40; seed++)
    it(`Schienen und Abgriffe, Startwert ${seed}`, () => {
      const r = random(seed);
      const base = new Y.Doc();
      S.initDoc(base);
      const symbols = new Map<string, S.SymbolDef>();
      const potential = S.newId();
      const grid = (from: number, steps: number) => from + r.next(steps) * S.GRID;
      const newRail = () => ({ potentialId: potential, y: grid(3000, 40), x1: grid(3000, 20), x2: grid(20000, 40) });
      const start = { userId: 'start', now: () => ++clock };
      for (let i = 0; i < 2; i++) S.createRail(base, start, newRail());
      const copies = ['anna', 'beat', 'cleo'].map((n) => replica(base, n));
      type Copy = (typeof copies)[number];
      /** Je Abgriff: wer ihn gesetzt hat, wo und mit welcher Leitung. Nur diese Person kann ihn zurücknehmen. */
      const taps = new Map<string, { by: Copy; railId: string; x: number; connection: string }>();
      /** Abgriffe, die ihre Urheberin gesetzt und nicht zurückgenommen hat. */
      const alive = new Set<string>();
      /**
       * Übernimmt, was ein eigener Schritt (abgreifen, rückgängig, wiederholen) an den eigenen Abgriffen geändert hat.
       * Nach anderen Schritten wird nichts nachgeführt, damit ein Verlust durch Abgleich oder Schienenbefehle auffällt.
       */
      const track = (c: Copy, before: S.PageModel) => {
        const after = S.readPage(c.doc);
        for (const [id, tap] of taps) {
          if (tap.by !== c || before.junctions.has(id) === after.junctions.has(id)) continue;
          if (after.junctions.has(id)) alive.add(id); else alive.delete(id);
        }
      };
      for (let step = 0; step < 150; step++) {
        const c = r.pick(copies)!;
        const model = S.readPage(c.doc);
        const rail = r.pick([...model.rails.values()]);
        const action = r.next(12);
        if (action === 0 || (!rail && action < 6)) c.history.push(S.createRail(c.doc, c.ctx, newRail()).applied);
        else if (action === 1 && rail) c.history.push(S.moveRails(c.doc, c.ctx, [rail.id], (r.next(9) - 4) * S.GRID));
        else if (action === 2 && rail) { const x1 = grid(3000, 40); c.history.push(S.resizeRail(c.doc, c.ctx, rail.id, x1, x1 + (1 + r.next(60)) * S.GRID)); }
        else if (action === 3 && rail && r.next(2) === 0) c.history.push(S.removeRails(c.doc, c.ctx, [rail.id]));
        else if ((action === 4 || action === 5) && rail && rail.x1 < rail.x2) {
          const x = rail.x1 + r.next((rail.x2 - rail.x1) / S.GRID + 1) * S.GRID;
          const made = S.connect(c.doc, c.ctx, symbols, { type: 'free', point: [grid(3000, 80), grid(15000, 20)] }, { type: 'rail', rail: rail.id, x });
          if (!made) continue;
          c.history.push(made.applied);
          // Ein schon vorhandener Abgriff an dieser Stelle wird mitbenutzt und gehört dann nicht zu diesem Befehl.
          const id = (made.end as { junction: string }).junction;
          if (!model.junctions.has(id) && !taps.has(id)) {
            const connection = [...S.readPage(c.doc).connections.values()].find((w) => 'junction' in w.b && w.b.junction === id)!.id;
            taps.set(id, { by: c, railId: rail.id, x, connection });
            track(c, model);
          }
        } else if (action === 6) { c.history.undo(); track(c, model); }
        else if (action === 7) { c.history.redo(); track(c, model); }
        else merge(r.pick(copies)!.doc, c.doc);
      }
      for (let i = 0; i < 20; i++) merge(r.pick(copies)!.doc, r.pick(copies)!.doc);
      for (const x of copies) for (const y of copies) merge(x.doc, y.doc);

      const views = copies.map((x) => S.readPage(x.doc));
      for (const view of views.slice(1)) expect(view).toEqual(views[0]);
      const model = views[0]!;
      // Kein Abgriff verloren: Was seine Urheberin nicht zurückgenommen hat, ist samt Schienenbezug, Lage und Leitung da.
      for (const id of alive) {
        const tap = taps.get(id)!, junction = model.junctions.get(id);
        expect(junction, id).toBeDefined();
        expect([junction!.railId, junction!.pos[0]]).toEqual([tap.railId, tap.x]);
        const rail = model.rails.get(tap.railId);
        // Die Höhe gehört der Schiene.
        if (rail) expect(junction!.pos[1]).toBe(rail.y);
        expect(model.connections.get(tap.connection)?.b).toEqual({ junction: id });
      }
      // Zurückgenommene Abgriffe tauchen nicht wieder auf.
      for (const id of taps.keys()) if (!alive.has(id)) expect(model.junctions.has(id), id).toBe(false);
      expect(taps.size).toBeGreaterThan(0);
      // Export und Import erhalten Schienen und Abgriffe.
      const docs = S.emptyProjectDocs(new Y.Doc());
      S.initDoc(docs.index);
      const page = S.newId();
      docs.pages.set(page, copies[0]!.doc);
      const again = S.readProjectFile(S.writeProjectFile(docs, 'Zufall', new Date(Date.UTC(2026, 0, 1)))).docs.pages.get(page)!;
      expect(S.readPage(again)).toEqual(model);
    });
});
