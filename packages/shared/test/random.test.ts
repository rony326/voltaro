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
