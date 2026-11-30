import fs from 'node:fs';
import { expect, it } from 'vitest';
import * as S from '../src';

it('das Beispielprojekt ist lesbar und ohne Hinweise', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  expect(S.checkIndex(S.readIndex(docs.index))).toEqual([]);
  expect([docs.locations.size, docs.pages.size]).toEqual([2, 4]);
  const symbols = S.readSymbols(docs.index);
  const devices = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readDevices(d)].map(([id, device]) => [id, { ...device, locationId }] as const)));
  for (const page of docs.pages.values()) expect(S.checkPage(S.readPage(page), symbols, devices)).toEqual([]);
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
  expect(S.legendTable({ projectName: 'B', indexDoc: docs.index, project, symbols, pages: models }, [...docs.locations.keys()][0]!, S.DEFAULT_LEGEND).rows).toHaveLength(2);
  const [strip] = project.strips();
  const rows = S.terminalPlan(project, strip!.id);
  expect([rows.length, rows.filter((r) => r.reserve).length, rows[0]!.external.cable]).toEqual([4, 2, '-W1']);
});
