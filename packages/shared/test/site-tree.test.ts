import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

type Site = Partial<Record<'building' | 'section' | 'room', string>>;

function project() {
  const p = plant();
  const first = S.readIndex(p.index).locations.get(p.s1.id)!.plantId;
  const cabinet = (tag: string, site: Site = {}, plantId = first) => {
    const id = S.createLocation(p.index, A, { plantId, tag, name: '' }).id;
    set(id, site);
    return id;
  };
  const set = (id: string, site: Site, who = A, doc = p.index) => {
    for (const [field, value] of Object.entries(site)) S.setValue(doc, who, { kind: 'locations', id, field }, value);
  };
  const location = (id: string, doc = p.index) => S.readIndex(doc).locations.get(id)!;
  return { ...p, plantId: first, cabinet, set, location };
}

/** Gliederung als Text: Knoten eingerückt, Schränke mit führendem `+`. */
function outline(node: S.SiteNode, depth = 0): string[] {
  const pad = '  '.repeat(depth);
  return [
    ...node.children.flatMap((c) => [`${pad}${c.name}`, ...outline(c, depth + 1)]),
    ...node.locations.map((l) => `${pad}${l.tag.value}`),
  ];
}
const tree = (doc: Y.Doc) => outline(S.siteTree(S.readIndex(doc)));

describe('Projektbaum nach Standort', () => {
  it('gliedert nach Gebäude, Gebäudeteil und Raum und überspringt fehlende Ebenen', () => {
    const p = project();
    p.set(p.s1.id, { building: 'Werkhof', section: 'Nord', room: 'Keller' });
    p.set(p.s2.id, { building: 'Werkhof', room: 'Estrich' });
    p.cabinet('+S3', { building: 'Werkhof' });
    p.cabinet('+S4', { section: 'Anbau' });
    p.cabinet('+S5', { room: 'Technik' });
    p.cabinet('+S6', { building: 'Werkhof', section: 'Nord' });
    expect(tree(p.index)).toEqual([
      'Anbau', '  +S4',
      'Technik', '  +S5',
      'Werkhof',
      '  Estrich', '    +S2',
      '  Nord', '    Keller', '      +S1', '    +S6',
      '  +S3',
    ]);
  });

  it('hält gleich benannte Angaben verschiedener Ebenen auseinander', () => {
    const p = project();
    p.set(p.s1.id, { building: 'Keller' });
    p.set(p.s2.id, { room: 'Keller' });
    expect(tree(p.index)).toEqual(['Keller', '  +S1', 'Keller', '  +S2']);
  });

  it('stellt Schränke ganz ohne Angaben unter «Ohne Standort» an den Schluss', () => {
    const p = project();
    p.set(p.s2.id, { building: 'Zentrale' });
    p.cabinet('+S3', { building: '  ', room: '' });
    expect(tree(p.index)).toEqual(['Zentrale', '  +S2', S.T.noSite, '  +S1', '  +S3']);
    expect(S.T.noSite).toBe('Ohne Standort');
  });

  it('zeigt ohne Schränke nichts und «Ohne Standort» nur bei Bedarf', () => {
    const p = project();
    p.set(p.s1.id, { room: 'A' });
    p.set(p.s2.id, { room: 'A' });
    expect(tree(p.index)).toEqual(['A', '  +S1', '  +S2']);
    expect(tree(new Y.Doc())).toEqual([]);
  });

  it('sortiert Namen und Kennzeichen numerisch', () => {
    const p = project();
    p.set(p.s1.id, { building: 'Haus 10' });
    p.set(p.s2.id, { building: 'Haus 2' });
    p.cabinet('+S10', { building: 'Haus 2' });
    p.cabinet('+S9', { building: 'Haus 2' });
    p.cabinet('+S3', { building: 'Äussere Halle' });
    p.cabinet('+S4', { building: 'Zentrale' });
    expect(tree(p.index)).toEqual(['Äussere Halle', '  +S3', 'Haus 2', '  +S2', '  +S9', '  +S10', 'Haus 10', '  +S1', 'Zentrale', '  +S4']);
  });

  it('lässt gelöschte Schränke und solche ohne Anlage weg', () => {
    const p = project();
    const other = S.createPlant(p.index, A, { tag: '=A2', name: '' }).id;
    p.cabinet('+S7', { building: 'X' }, other);
    S.deleteEntity(p.index, A, 'plants', other);
    S.deleteEntity(p.index, A, 'locations', p.s2.id);
    expect(tree(p.index)).toEqual([S.T.noSite, '  +S1']);
  });
});

describe('Standortfelder', () => {
  it('schlagen vorhandene Werte je einmal und sortiert vor', () => {
    const p = project();
    p.set(p.s1.id, { building: 'Haus 10' });
    p.set(p.s2.id, { building: 'Haus 2' });
    p.cabinet('+S3', { building: ' Haus 2 ' });
    const gone = p.cabinet('+S4', { building: 'Alt' });
    S.deleteEntity(p.index, A, 'locations', gone);
    expect(S.siteSuggestions(S.readIndex(p.index), 'building')).toEqual(['Haus 2', 'Haus 10']);
    expect(S.siteSuggestions(S.readIndex(p.index), 'room')).toEqual([]);
  });

  it('liegen flach und verlieren beim gleichzeitigen ersten Setzen nichts', () => {
    const p = project();
    const other = new Y.Doc();
    sync(p.index, other);
    p.set(p.s1.id, { building: 'Nord', section: 'a', room: '1' });
    p.set(p.s1.id, { building: 'Süd', section: 'b', room: '2' }, B, other);
    sync(p.index, other);
    for (const doc of [p.index, other]) {
      const l = p.location(p.s1.id, doc);
      expect(l.building.conflict).toBe(true);
      expect(l.building.candidates.map((c) => c.v).sort()).toEqual(['Nord', 'Süd']);
      expect(l.section.candidates.map((c) => c.v).sort()).toEqual(['a', 'b']);
      expect(l.room.candidates.map((c) => c.v).sort()).toEqual(['1', '2']);
    }
    const stored = S.entityMap(p.index, 'locations').get(p.s1.id)!;
    expect([...stored.values()].some((v) => v instanceof Y.Array && stored.has('building'))).toBe(false);
    expect([...stored.keys()].filter((k) => k.startsWith('building#'))).toHaveLength(2);
    expect(S.checkIndex(S.readIndex(p.index)).filter((i) => i.code === 'conflict' && i.id === p.s1.id).map((i) => i.field)).toEqual(['building', 'section', 'room']);
  });

  it('lässt sich beim ersten Setzen rückgängig machen und wiederholen', () => {
    const p = project();
    const history = new S.CommandHistory(A);
    history.push(S.setValue(p.index, A, { kind: 'locations', id: p.s1.id, field: 'room' }, 'Keller'));
    expect(history.undo()!.skipped).toBe(0);
    expect(p.location(p.s1.id).room.value).toBe('');
    expect(history.redo()!.skipped).toBe(0);
    expect(p.location(p.s1.id).room.value).toBe('Keller');
  });

  it('bleiben in Projektdatei, Vergleich und Wiederherstellung erhalten', () => {
    const p = project();
    const docs = () => S.readProjectFile(S.writeProjectFile(S.emptyProjectDocs(p.index), 'T', new Date(0))).docs;
    const empty = docs();
    p.set(p.s1.id, { building: 'Werkhof', room: 'Keller' });
    const filled = docs();
    expect(p.location(p.s1.id, filled.index).building.value).toBe('Werkhof');
    expect(p.location(p.s1.id, filled.index).room.value).toBe('Keller');
    const change = S.compareStates(empty, filled).changes.find((c) => c.id === p.s1.id)!;
    expect(change.fields).toEqual(expect.arrayContaining([{ field: 'building', before: '', after: 'Werkhof' }, { field: 'room', before: '', after: 'Keller' }]));
    expect(S.FIELD_NAMES.building).toBe('Gebäude');
    expect(S.FIELD_NAMES.section).toBe('Gebäudeteil');
    expect(S.FIELD_NAMES.room).toBe('Raum');
    // Zurück auf leer, dann wieder auf den gefüllten Stand.
    S.restoreDoc(p.index, S.restorePlan(empty, docs())[0]!, A);
    expect(p.location(p.s1.id).building.value).toBe('');
    S.restoreDoc(p.index, S.restorePlan(filled, docs())[0]!, A);
    expect(p.location(p.s1.id).building.value).toBe('Werkhof');
  });

  it('stehen als Platzhalter in Schriftfeld und Deckblatt bereit', () => {
    const p = project();
    const page = p.page(p.s1, '1');
    p.set(p.s1.id, { building: 'Werkhof', section: 'Nordflügel', room: 'Keller' });
    S.setSetting(p.index, A, 'titleBlock', [{ x: 0, w: 1000, y: 0, h: 2000, label: '', value: '[{building}|{section}|{room}]', size: 250 }]);
    expect(S.fieldValues(p.index, p.s1.id)).toMatchObject({ building: 'Werkhof', section: 'Nordflügel', room: 'Keller' });
    const index = S.readIndex(p.index);
    const project_ = S.resolveProject({ indexDoc: p.index, index, symbols: S.readSymbols(p.index), devices: new Map(), terminals: new Map(), extracts: new Map() });
    const sheets = S.buildDocumentation({ projectName: 'P', indexDoc: p.index, project: project_, symbols: S.readSymbols(p.index), pages: new Map([[page.id, page.model()]]) });
    const texts = (s: S.Sheet) => s.draw().shapes.flatMap((x) => (x.t === 'text' ? [x.text] : []));
    const of = (tag: string) => sheets.filter((s) => s.section.includes(tag));
    for (const sheet of of('+S1').filter((s) => s.part === 'cover' || s.part === 'schematics')) expect(texts(sheet)).toContain('[Werkhof|Nordflügel|Keller]');
    const cover = (tag: string) => texts(of(tag).find((s) => s.part === 'cover')!);
    expect(cover('+S1')).toEqual(expect.arrayContaining(['Gebäude', 'Werkhof', 'Gebäudeteil', 'Nordflügel', 'Raum', 'Keller']));
    // Ohne Angaben bleibt das Deckblatt wie bisher, die Platzhalter sind leer.
    expect(cover('+S2')).toContain('[||]');
    for (const label of ['Gebäude', 'Gebäudeteil', 'Raum']) expect(cover('+S2')).not.toContain(label);
  });
});
