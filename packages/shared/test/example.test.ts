import fs from 'node:fs';
import { expect, it } from 'vitest';
import * as S from '../src';

it('das Beispielprojekt ist lesbar und ohne Hinweise', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  expect(S.checkIndex(S.readIndex(docs.index))).toEqual([]);
  expect([docs.locations.size, docs.pages.size]).toEqual([2, 6]);
  const symbols = S.readSymbols(docs.index);
  const devices = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readDevices(d)].map(([id, device]) => [id, { ...device, locationId }] as const)));
  for (const page of docs.pages.values()) expect(S.checkPage(S.readPage(page), symbols, devices, S.readIndex(docs.index).wireColors)).toEqual([]);
  const index = S.readIndex(docs.index);
  const terminals = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readTerminals(d)].map(([id, t]) => [id, { ...t, locationId }] as const)));
  const project = S.resolveProject({ indexDoc: docs.index, index, symbols, devices, terminals, extracts: new Map([...docs.pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])) });
  // Bewusst offen bleiben die Einspeisungen ohne Gegenstück und nicht verdrahtete Pflichtanschlüsse.
  expect(project.issues.filter((i) => !['ref-open', 'pin-open'].includes(i.code))).toEqual([]);
  const notes = [...project.annotations.values()].flat().map((a) => a.shape.text);
  expect(notes.some((n) => n.startsWith('→ +S1/'))).toBe(true);
  expect(notes.some((n) => n.startsWith('→ +S2/'))).toBe(true);
  const models = new Map([...docs.pages].map(([id, d]) => [id, S.readPage(d)]));
  const sheets = S.buildDocumentation({ projectName: 'B', indexDoc: docs.index, project, symbols, pages: models });
  // Das Beispielprojekt hat noch keine Front-Seite; alle übrigen Teile kommen vor.
  expect(new Set(sheets.map((s) => s.part))).toEqual(new Set(S.DOC_PARTS.filter((p) => p !== 'fronts')));
  expect(S.legendTable({ projectName: 'B', indexDoc: docs.index, project, symbols, pages: models }, [...docs.locations.keys()][0]!, S.DEFAULT_LEGEND).rows).toHaveLength(10);
  const strip = project.strips().find((s) => s.locationId === [...docs.locations.keys()][1]);
  const rows = S.terminalPlan(project, strip!.id);
  expect([rows.length, rows.filter((r) => r.reserve).length, rows[0]!.external.cable]).toEqual([4, 2, '-W1']);
  // Die beiden Seiten mit Schienen: L1, N und PE laufen von den Kraftabgängen zu den Buskomponenten weiter.
  const named = (name: string) => [...index.pages.values()].find((p) => p.name.value === name)!.id;
  const [power, bus] = [models.get(named('Kraftabgänge'))!, models.get(named('Buskomponenten'))!];
  expect([power.rails.size, bus.rails.size]).toEqual([5, 9]);
  const continued = [...power.rails.values()].filter((r) => project.continuation(r.id).right?.pageId === named('Buskomponenten'));
  expect(continued.map((r) => index.potentials.get(r.potentialId)!.name.value)).toEqual(['L1', 'N', 'PE']);
  for (const model of [power, bus]) expect([...model.junctions.values()].filter((j) => !j.railId)).toEqual([]);
});

it('das Beispielprojekt zeigt die Vererbung der Aderfarben', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  const index = S.readIndex(docs.index);
  const page = (name: string) => S.readPage(docs.pages.get([...index.pages.values()].find((p) => p.name.value === name)!.id)!);
  const codes = (name: string) => [...S.wireLooks(page(name), index).values()].map((look) => look.code);
  // Motorabgang: Die Abbruchstellen oben (mit ihrem Potenzial als Quelle) geben BR, SW und GR vor; die Leitungen dahinter erben sie.
  expect(codes('Motorabgang Förderband').sort()).toEqual(['BR', 'BR', 'BR', 'GR', 'GR', 'GR', 'SW', 'SW', 'SW']);
  // Keine Leitung trägt das Potenzial der Abbruchstelle noch einmal von Hand.
  expect([...page('Motorabgang Förderband').connections.values()].filter((c) => c.potentialId)).toEqual([]);
  // Buskomponenten: zweifarbiger Eintrag für 0 V.
  expect(codes('Buskomponenten').includes('WS-DBL')).toBe(true);
});

it('das Beispielprojekt ordnet Relaisausgang Q1 des Miniservers einem Kanalkontakt im Strompfad zu', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  const index = S.readIndex(docs.index);
  expect(index.schemaVersion).toBe(S.SCHEMA_VERSION);
  const symbols = S.readSymbols(docs.index);
  expect([...symbols.keys()].filter((k) => k.startsWith('loxone:')).sort()).toEqual(['loxone:miniserver-compact@5', 'loxone:nano-di-tree@5', 'loxone:relay-extension@5']);
  const devices = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readDevices(d)].map(([id, device]) => [id, { ...device, locationId }] as const)));
  const terminals = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readTerminals(d)].map(([id, t]) => [id, { ...t, locationId }] as const)));
  const project = S.resolveProject({ indexDoc: docs.index, index, symbols, devices, terminals, extracts: new Map([...docs.pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])) });
  const pageOf = (name: string) => [...index.pages.values()].find((p) => p.name.value === name)!.id;
  const contact = [...S.readPage(docs.pages.get(pageOf('Steuerung'))!).placements.values()].find((p) => S.isChannelContactKey(p.symbol))!;
  expect(['1', '2'].map((pin) => contact.pinNames?.[pin]?.value)).toEqual(['Q1.1', 'Q1.2']);
  const server = S.channelSource(project, contact.deviceId!)!;
  expect([server.pageId, server.placement.s]).toEqual([pageOf('Buskomponenten'), 'loxone:miniserver-compact@5']);
  const texts = (id: string) => (project.annotations.get(id) ?? []).map((a) => a.shape.text);
  expect(texts(server.placement.id)).toEqual([expect.stringMatching(/^Q1\.1\/Q1\.2 {2}2\.\d+$/)]);
  expect(texts(contact.id)).toEqual([expect.stringMatching(/^\(5\.\d+\)$/)]);
});

it('das Beispielprojekt verwendet die aktuelle Fassung jedes Grundsymbols', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  const current = new Map(S.LIBRARY.map((s) => [s.id, s.version]));
  const stale = [...S.readSymbols(docs.index).values()].filter((s) => current.has(s.id) && current.get(s.id) !== s.version).map((s) => `${s.id}@${s.version}`);
  expect(stale).toEqual([]);
});
