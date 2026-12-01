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
  expect(new Set(sheets.map((s) => s.part))).toEqual(new Set(S.DOC_PARTS));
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
  const codes = (name: string) => {
    const model = page(name);
    return [...S.wireLooks(model, index)].map(([id, look]) => [model.connections.get(id)!.potentialId ? 'eigen' : 'geerbt', look.code] as const);
  };
  // Motorabgang: Die Abbruchstellen oben geben BR, SW und GR vor; die Leitungen hinter Leitungsschutzschalter und Hauptkontakten erben sie.
  const motor = codes('Motorabgang Förderband');
  expect(motor.filter(([kind]) => kind === 'eigen').map(([, code]) => code).sort()).toEqual(['BR', 'GR', 'SW']);
  expect(motor.filter(([kind]) => kind === 'geerbt').map(([, code]) => code).sort()).toEqual(['BR', 'BR', 'GR', 'GR', 'SW', 'SW']);
  // Buskomponenten: zweifarbiger Eintrag für 0 V.
  expect(codes('Buskomponenten').some(([, code]) => code === 'WS-DBL')).toBe(true);
});
