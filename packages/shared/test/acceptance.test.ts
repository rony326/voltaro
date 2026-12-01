/** Abnahmekriterien am Beispielprojekt. */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as S from '../src';

const load = () => S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro'))).docs;
const ctx: S.CommandContext = { userId: 'abnahme', now: () => Date.UTC(2027, 0, 1) };
/**
 * Alle Texte der Dokumentation und aller Listen. Ohne das Blatt «Farben»: Dessen Nutzung ist freier Text («L1») und
 * verweist auf nichts.
 */
function everything(docs: S.ProjectDocs): string {
  const state = S.loadState(docs);
  const sheets = S.buildDocumentation({ projectName: 'B', ...state }).filter((s) => s.part !== 'colors');
  return sheets.flatMap((s) => [s.section, s.name, s.number, ...s.draw().shapes.flatMap((x) => (x.t === 'text' ? [x.text] : []))]).join('\n');
}

describe('Beispielprojekt', () => {
  it('hat zwei Schränke, Querverweise, Klemmenleisten, einen KNX- und einen Loxone-Teil', () => {
    const state = S.loadState(load());
    expect(state.index.locations.size).toBe(2);
    expect(state.project.strips().length).toBeGreaterThan(0);
    const categories = [...state.pages.values()].flatMap((m) => [...m.placements.values()].map((p) => state.symbols.get(p.symbol)!.category));
    expect(categories).toContain('KNX');
    expect(categories.some((c) => c.startsWith('Loxone'))).toBe(true);
    expect([...state.project.annotations.values()].flat().length).toBeGreaterThan(0);
  });
});

describe('Umbenennen aktualisiert alles', () => {
  it('Schrank, Betriebsmittel, Klemmenleiste, Kabel, Potenzial und Seite in jeder Auswertung', () => {
    const docs = load();
    const before = S.loadState(docs);
    const [first] = [...before.index.locations.values()].sort(S.byOrder);
    const strip = before.project.strips()[0]!;
    const device = [...before.project.byDevice].map(([id]) => before.project.devices.get(id)!).find((d) => d.tag.value.includes('F'))!;
    const cable = [...before.index.cables.values()][0]!;
    const potential = [...before.index.potentials.values()].find((p) => p.name.value === 'L1')!;
    const page = [...before.index.pages.values()].find((p) => p.locationId === first!.id)!;
    const renames = [
      { doc: docs.index, kind: 'locations' as const, id: first!.id, field: 'tag', from: first!.tag.value, to: '+NEUSCHRANK' },
      { doc: docs.locations.get(device.locationId)!, kind: 'devices' as const, id: device.id, field: 'tag', from: device.tag.value, to: '-NEUGERAET' },
      { doc: docs.locations.get(strip.locationId)!, kind: 'devices' as const, id: strip.id, field: 'tag', from: strip.tag.value, to: '-NEULEISTE' },
      { doc: docs.index, kind: 'cables' as const, id: cable.id, field: 'tag', from: cable.tag.value, to: '-NEUKABEL' },
      { doc: docs.index, kind: 'potentials' as const, id: potential.id, field: 'name', from: potential.name.value, to: 'NEUPOTENZIAL' },
      { doc: docs.index, kind: 'pages' as const, id: page.id, field: 'number', from: page.number.value, to: '77' },
    ];
    const old = everything(docs);
    for (const r of renames) expect(old, r.from).toContain(r.from);
    for (const r of renames) S.setValue(r.doc, ctx, { kind: r.kind, id: r.id, field: r.field }, r.to);
    const text = everything(docs);
    for (const r of renames.slice(0, 5)) {
      expect(text, r.to).toContain(r.to);
      // Das alte Kennzeichen kommt nirgends mehr vor, auch nicht als Teil eines Verweises.
      expect(text.split(/[\n ,:;/→←()]+/).filter((word) => word === r.from || word.startsWith(`${r.from}:`)), r.from).toEqual([]);
    }
    // Verweise nennen die neue Seitennummer.
    expect(text).toMatch(/\b77\.\d/);
  });
});
